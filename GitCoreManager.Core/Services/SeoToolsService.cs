using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Web;
using GitCoreManager.Core.Models;

namespace GitCoreManager.Core.Services;

public class SeoToolsService
{
    private readonly HttpClient _http;

    public SeoToolsService(HttpClient? http = null)
    {
        _http = http ?? new HttpClient();
        _http.Timeout = TimeSpan.FromSeconds(25);
    }

    public async Task<List<BingSite>> GetBingSitesAsync(string apiKey)
    {
        var url = $"https://ssl.bing.com/webmaster/api.svc/json/GetUserSites?apikey={HttpUtility.UrlEncode(apiKey)}";
        var res = await _http.GetAsync(url);
        res.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var list = new List<BingSite>();
        if (!doc.RootElement.TryGetProperty("d", out var arr)) return list;
        foreach (var el in arr.EnumerateArray())
        {
            list.Add(new BingSite
            {
                Url = el.TryGetProperty("Url", out var u) ? u.GetString() ?? "" : "",
                IsVerified = el.TryGetProperty("IsVerified", out var v) && v.GetBoolean(),
                Role = el.TryGetProperty("Role", out var r) ? r.GetString() ?? "Administrator" : "Administrator"
            });
        }
        return list;
    }

    public async Task<bool> PushIndexNowAsync(string domain, string key, List<string> urls)
    {
        var payload = new
        {
            host = domain,
            key,
            keyLocation = $"https://{domain}/{key}.txt",
            urlList = urls
        };
        using var content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
        var res = await _http.PostAsync("https://api.indexnow.org/indexnow", content);
        return res.IsSuccessStatusCode || (int)res.StatusCode == 202;
    }

    public async Task<SiteRobotsCheck> CheckRobotsAndSitemapAsync(string domain)
    {
        var result = new SiteRobotsCheck { Domain = domain };
        try
        {
            var rRes = await _http.GetAsync($"https://{domain}/robots.txt");
            result.RobotsStatus = (int)rRes.StatusCode;
            if (rRes.IsSuccessStatusCode)
            {
                var txt = await rRes.Content.ReadAsStringAsync();
                var m = Regex.Match(txt, @"Sitemap:\s*(.+)", RegexOptions.IgnoreCase);
                result.HasSitemapDirective = m.Success;
                result.SitemapUrl = m.Success ? m.Groups[1].Value.Trim() : $"https://{domain}/sitemap.xml";
            }
            else
            {
                result.SitemapUrl = $"https://{domain}/sitemap.xml";
            }

            var sRes = await _http.GetAsync(result.SitemapUrl);
            result.SitemapStatus = (int)sRes.StatusCode;
        }
        catch
        {
            result.RobotsStatus = 0;
            result.SitemapStatus = 0;
        }
        return result;
    }

    public async Task<PageSpeedResult> RunPageSpeedAsync(string domain, string? apiKey)
    {
        var target = $"https://{domain}";
        var url = $"https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url={HttpUtility.UrlEncode(target)}&category=performance&category=seo&category=accessibility&category=best-practices&strategy=mobile";
        if (!string.IsNullOrWhiteSpace(apiKey))
            url += $"&key={HttpUtility.UrlEncode(apiKey)}";

        var res = await _http.GetAsync(url);
        if (!res.IsSuccessStatusCode)
        {
            return new PageSpeedResult { Domain = domain, Error = $"HTTP {(int)res.StatusCode}" };
        }

        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var cats = doc.RootElement.GetProperty("lighthouseResult").GetProperty("categories");
        var audits = doc.RootElement.GetProperty("lighthouseResult").GetProperty("audits");

        int Score(string key) => cats.TryGetProperty(key, out var c) && c.TryGetProperty("score", out var s) && s.ValueKind == JsonValueKind.Number
            ? (int)Math.Round(s.GetDouble() * 100) : 0;

        string Metric(string key) => audits.TryGetProperty(key, out var a) && a.TryGetProperty("displayValue", out var dv)
            ? dv.GetString() ?? "-" : "-";

        return new PageSpeedResult
        {
            Domain = domain,
            PerformanceScore = Score("performance"),
            SeoScore = Score("seo"),
            AccessibilityScore = Score("accessibility"),
            BestPracticesScore = Score("best-practices"),
            Lcp = Metric("largest-contentful-paint"),
            Fcp = Metric("first-contentful-paint"),
            Cls = Metric("cumulative-layout-shift")
        };
    }

    public async Task<MetaAuditResult> AuditMetaAndSchemaAsync(string domain)
    {
        try
        {
            var html = await _http.GetStringAsync($"https://{domain}");
            var titleMatch = Regex.Match(html, @"<title[^>]*>(.*?)</title>", RegexOptions.IgnoreCase | RegexOptions.Singleline);
            var descMatch = Regex.Match(html, @"<meta[^>]+name=[""']description[""'][^>]+content=[""'](.*?)[""']", RegexOptions.IgnoreCase | RegexOptions.Singleline);
            var title = titleMatch.Success ? System.Net.WebUtility.HtmlDecode(titleMatch.Groups[1].Value.Trim()) : null;
            var desc = descMatch.Success ? System.Net.WebUtility.HtmlDecode(descMatch.Groups[1].Value.Trim()) : null;

            return new MetaAuditResult
            {
                Domain = domain,
                Title = title,
                TitleLength = title?.Length ?? 0,
                Description = desc,
                DescLength = desc?.Length ?? 0,
                HasCanonical = Regex.IsMatch(html, @"<link[^>]+rel=[""']canonical[""']", RegexOptions.IgnoreCase),
                HasSchema = Regex.IsMatch(html, @"application/ld\+json", RegexOptions.IgnoreCase),
                HasOgImage = Regex.IsMatch(html, @"property=[""']og:image[""']", RegexOptions.IgnoreCase)
            };
        }
        catch (Exception ex)
        {
            return new MetaAuditResult { Domain = domain, Error = ex.Message };
        }
    }
}
