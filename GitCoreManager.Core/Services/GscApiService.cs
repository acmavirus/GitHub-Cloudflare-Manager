using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Web;
using GitCoreManager.Core.Models;

namespace GitCoreManager.Core.Services;

public class GscApiService
{
    private readonly HttpClient _http;
    private readonly GoogleAuthService _auth;

    public GscApiService(GoogleAuthService auth, HttpClient? http = null)
    {
        _auth = auth;
        _http = http ?? new HttpClient();
    }

    public async Task<string> EnsureValidTokenAsync(GSCAccount account)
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

    public async Task<List<(string SiteUrl, string PermissionLevel)>> GetSitesAsync(string token)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, "https://www.googleapis.com/webmasters/v3/sites");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var res = await _http.SendAsync(req);
        res.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var list = new List<(string, string)>();
        if (!doc.RootElement.TryGetProperty("siteEntry", out var entries)) return list;
        foreach (var el in entries.EnumerateArray())
        {
            var url = el.GetProperty("siteUrl").GetString() ?? "";
            var perm = el.TryGetProperty("permissionLevel", out var pl) ? pl.GetString() ?? "siteFullUser" : "siteFullUser";
            list.Add((url, perm));
        }
        return list;
    }

    public async Task<(long Clicks, long Impressions, double Ctr, double Position, List<GSCQueryMetric> Queries, List<GSCPageMetric> Pages)> GetPerformance28DaysAsync(
        string token, string siteUrl)
    {
        var end = DateTime.UtcNow.Date.AddDays(-1).ToString("yyyy-MM-dd");
        var start = DateTime.UtcNow.Date.AddDays(-29).ToString("yyyy-MM-dd");
        var encodedSite = HttpUtility.UrlEncode(siteUrl);
        var endpoint = $"https://www.googleapis.com/webmasters/v3/sites/{encodedSite}/searchAnalytics/query";

        async Task<JsonDocument> QueryAsync(string[]? dimensions, int rowLimit)
        {
            var bodyObj = dimensions == null
                ? (object)new { startDate = start, endDate = end, rowLimit }
                : new { startDate = start, endDate = end, dimensions, rowLimit };
            using var req = new HttpRequestMessage(HttpMethod.Post, endpoint)
            {
                Content = new StringContent(JsonSerializer.Serialize(bodyObj), Encoding.UTF8, "application/json")
            };
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            var res = await _http.SendAsync(req);
            res.EnsureSuccessStatusCode();
            return JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        }

        using var totalDoc = await QueryAsync(null, 1);
        long clicks = 0, impr = 0;
        double ctr = 0, pos = 0;
        if (totalDoc.RootElement.TryGetProperty("rows", out var tRows) && tRows.GetArrayLength() > 0)
        {
            var r = tRows[0];
            clicks = (long)(r.GetProperty("clicks").GetDouble());
            impr = (long)(r.GetProperty("impressions").GetDouble());
            ctr = Math.Round(r.GetProperty("ctr").GetDouble() * 100, 2);
            pos = Math.Round(r.GetProperty("position").GetDouble(), 1);
        }

        var queries = new List<GSCQueryMetric>();
        using var qDoc = await QueryAsync(new[] { "query" }, 100);
        if (qDoc.RootElement.TryGetProperty("rows", out var qRows))
        {
            foreach (var r in qRows.EnumerateArray())
            {
                queries.Add(new GSCQueryMetric
                {
                    Query = r.GetProperty("keys")[0].GetString() ?? "",
                    Clicks = (long)r.GetProperty("clicks").GetDouble(),
                    Impressions = (long)r.GetProperty("impressions").GetDouble(),
                    Ctr = Math.Round(r.GetProperty("ctr").GetDouble() * 100, 2),
                    Position = Math.Round(r.GetProperty("position").GetDouble(), 1)
                });
            }
        }

        var pages = new List<GSCPageMetric>();
        using var pDoc = await QueryAsync(new[] { "page" }, 50);
        if (pDoc.RootElement.TryGetProperty("rows", out var pRows))
        {
            foreach (var r in pRows.EnumerateArray())
            {
                pages.Add(new GSCPageMetric
                {
                    Page = r.GetProperty("keys")[0].GetString() ?? "",
                    Clicks = (long)r.GetProperty("clicks").GetDouble(),
                    Impressions = (long)r.GetProperty("impressions").GetDouble(),
                    Ctr = Math.Round(r.GetProperty("ctr").GetDouble() * 100, 2),
                    Position = Math.Round(r.GetProperty("position").GetDouble(), 1)
                });
            }
        }

        return (clicks, impr, ctr, pos, queries, pages);
    }
}
