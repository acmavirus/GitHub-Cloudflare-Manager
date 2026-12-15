using System.Net.Http.Headers;
using System.Text.Json;
using GitCoreManager.Core.Models;

namespace GitCoreManager.Core.Services;

public class CloudflareApiService
{
    private readonly HttpClient _http;

    public CloudflareApiService(HttpClient? http = null)
    {
        _http = http ?? new HttpClient();
    }

    public async Task<List<CloudflareZone>> GetZonesAsync(string token, string accountName)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, "https://api.cloudflare.com/client/v4/zones?per_page=100");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var res = await _http.SendAsync(req);
        res.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var list = new List<CloudflareZone>();
        if (!doc.RootElement.TryGetProperty("result", out var result)) return list;

        foreach (var el in result.EnumerateArray())
        {
            var ns = new List<string>();
            if (el.TryGetProperty("name_servers", out var nss))
            {
                foreach (var n in nss.EnumerateArray())
                    if (n.GetString() is string s) ns.Add(s);
            }

            list.Add(new CloudflareZone
            {
                Id = el.GetProperty("id").GetString() ?? "",
                Name = el.GetProperty("name").GetString() ?? "",
                Status = el.TryGetProperty("status", out var st) ? st.GetString() ?? "" : "",
                AccountId = el.TryGetProperty("account", out var ac) && ac.TryGetProperty("id", out var aid) ? aid.GetString() ?? "" : "",
                AccountName = accountName,
                PlanName = el.TryGetProperty("plan", out var pl) && pl.TryGetProperty("name", out var pn) ? pn.GetString() ?? "Free" : "Free",
                NameServers = ns
            });
        }
        return list;
    }

    public async Task<List<DnsRecordItem>> GetDnsRecordsAsync(string token, string zoneId)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, $"https://api.cloudflare.com/client/v4/zones/{zoneId}/dns_records?per_page=100");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var res = await _http.SendAsync(req);
        res.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var list = new List<DnsRecordItem>();
        if (!doc.RootElement.TryGetProperty("result", out var result)) return list;

        foreach (var el in result.EnumerateArray())
        {
            list.Add(new DnsRecordItem
            {
                Id = el.GetProperty("id").GetString() ?? "",
                Type = el.GetProperty("type").GetString() ?? "A",
                Name = el.GetProperty("name").GetString() ?? "",
                Content = el.GetProperty("content").GetString() ?? "",
                Proxied = el.TryGetProperty("proxied", out var pr) && pr.GetBoolean(),
                Ttl = el.TryGetProperty("ttl", out var ttl) ? ttl.GetInt32() : 1
            });
        }
        return list;
    }
}
