using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using GitCoreManager.Core.Models;

namespace GitCoreManager.Core.Services;

public class Ga4ApiService
{
    private readonly HttpClient _http;
    private readonly GoogleAuthService _auth;

    public Ga4ApiService(GoogleAuthService auth, HttpClient? http = null)
    {
        _auth = auth;
        _http = http ?? new HttpClient();
    }

    public async Task<string> EnsureValidTokenAsync(GAAccount account)
    {
        if (!string.IsNullOrWhiteSpace(account.RefreshToken) &&
            account.ExpiresAt > 0 &&
            DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() >= account.ExpiresAt - 60_000)
        {
            var (token, expiresIn) = await _auth.RefreshTokenAsync(account.RefreshToken);
            account.Token = token;
            account.ExpiresAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + expiresIn * 1000L;
            return token;
        }
        return account.Token;
    }

    public async Task<List<GAProperty>> SyncAllPropertiesAsync(GAAccount account)
    {
        var token = await EnsureValidTokenAsync(account);
        using var req = new HttpRequestMessage(HttpMethod.Get, "https://analyticsadmin.googleapis.com/v1beta/accountSummaries");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var res = await _http.SendAsync(req);
        var json = await res.Content.ReadAsStringAsync();

        if (res.StatusCode == System.Net.HttpStatusCode.Unauthorized && !string.IsNullOrWhiteSpace(account.RefreshToken))
        {
            var (newToken, expiresIn) = await _auth.RefreshTokenAsync(account.RefreshToken);
            account.Token = newToken;
            account.ExpiresAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + expiresIn * 1000L;
            token = newToken;
            using var retryReq = new HttpRequestMessage(HttpMethod.Get, "https://analyticsadmin.googleapis.com/v1beta/accountSummaries");
            retryReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            res = await _http.SendAsync(retryReq);
            json = await res.Content.ReadAsStringAsync();
        }

        if (!res.IsSuccessStatusCode)
            throw new Exception($"Lỗi GA4 API ({res.StatusCode}): {json}");

        using var doc = JsonDocument.Parse(json);
        var list = new List<GAProperty>();
        if (!doc.RootElement.TryGetProperty("accountSummaries", out var summaries)) return list;

        foreach (var acc in summaries.EnumerateArray())
        {
            if (!acc.TryGetProperty("propertySummaries", out var props)) continue;
            foreach (var p in props.EnumerateArray())
            {
                var rawId = p.GetProperty("property").GetString() ?? "";
                var cleanId = rawId.Replace("properties/", "").Trim();
                var displayName = p.TryGetProperty("displayName", out var dn) ? dn.GetString() ?? cleanId : cleanId;

                var (measurementId, defaultUri) = await GetDataStreamAsync(token, cleanId);
                var (users, views, sessions) = await Get28DaySummaryAsync(token, cleanId);
                var realtime = await GetRealtimeUsersAsync(token, cleanId);

                list.Add(new GAProperty
                {
                    Id = cleanId,
                    PropertyId = cleanId,
                    Name = displayName,
                    MeasurementId = measurementId,
                    WebsiteUrl = defaultUri,
                    AccountId = account.Id,
                    ActiveUsers = users,
                    ScreenPageViews = views,
                    Sessions = sessions,
                    RealtimeUsers = realtime,
                    LastSyncedAt = DateTime.UtcNow.ToString("o")
                });
            }
        }
        return list;
    }

    private async Task<(string MeasurementId, string? DefaultUri)> GetDataStreamAsync(string token, string propertyId)
    {
        try
        {
            using var req = new HttpRequestMessage(HttpMethod.Get, $"https://analyticsadmin.googleapis.com/v1beta/properties/{propertyId}/dataStreams");
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var res = await _http.SendAsync(req);
            if (!res.IsSuccessStatusCode) return ("N/A", null);
            using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
            if (!doc.RootElement.TryGetProperty("dataStreams", out var streams) || streams.GetArrayLength() == 0)
                return ("N/A", null);
            var first = streams[0];
            if (first.TryGetProperty("webStreamData", out var web))
            {
                var mid = web.TryGetProperty("measurementId", out var m) ? m.GetString() ?? "N/A" : "N/A";
                var uri = web.TryGetProperty("defaultUri", out var u) ? u.GetString() : null;
                return (mid, uri);
            }
            return ("N/A", null);
        }
        catch { return ("N/A", null); }
    }

    private async Task<(long Users, long Views, long Sessions)> Get28DaySummaryAsync(string token, string propertyId)
    {
        try
        {
            var body = new
            {
                dateRanges = new[] { new { startDate = "28daysAgo", endDate = "today" } },
                metrics = new[] { new { name = "activeUsers" }, new { name = "screenPageViews" }, new { name = "sessions" } }
            };
            using var req = new HttpRequestMessage(HttpMethod.Post, $"https://analyticsdata.googleapis.com/v1beta/properties/{propertyId}:runReport")
            {
                Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json")
            };
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var res = await _http.SendAsync(req);
            if (!res.IsSuccessStatusCode) return (0, 0, 0);
            using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
            if (!doc.RootElement.TryGetProperty("rows", out var rows) || rows.GetArrayLength() == 0) return (0, 0, 0);
            var vals = rows[0].GetProperty("metricValues");
            long.TryParse(vals[0].GetProperty("value").GetString(), out var u);
            long.TryParse(vals[1].GetProperty("value").GetString(), out var v);
            long.TryParse(vals[2].GetProperty("value").GetString(), out var s);
            return (u, v, s);
        }
        catch { return (0, 0, 0); }
    }

    private async Task<long> GetRealtimeUsersAsync(string token, string propertyId)
    {
        try
        {
            var body = new { metrics = new[] { new { name = "activeUsers" } } };
            using var req = new HttpRequestMessage(HttpMethod.Post, $"https://analyticsdata.googleapis.com/v1beta/properties/{propertyId}:runRealtimeReport")
            {
                Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json")
            };
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var res = await _http.SendAsync(req);
            if (!res.IsSuccessStatusCode) return 0;
            using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
            if (!doc.RootElement.TryGetProperty("rows", out var rows) || rows.GetArrayLength() == 0) return 0;
            long.TryParse(rows[0].GetProperty("metricValues")[0].GetProperty("value").GetString(), out var u);
            return u;
        }
        catch { return 0; }
    }
}
