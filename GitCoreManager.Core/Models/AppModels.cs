using System.Text.Json.Serialization;

namespace GitCoreManager.Core.Models;

public class GitHubUser
{
    public long Id { get; set; }
    public string Login { get; set; } = "";
    public string? Name { get; set; }
    public string? AvatarUrl { get; set; }
    public string? HtmlUrl { get; set; }
    public int PublicRepos { get; set; }
    public int Followers { get; set; }
}

public class GitHubRepo
{
    public long Id { get; set; }
    public string Name { get; set; } = "";
    public string FullName { get; set; } = "";
    public bool Private { get; set; }
    public string HtmlUrl { get; set; } = "";
    public string CloneUrl { get; set; } = "";
    public string? Description { get; set; }
    public string? Language { get; set; }
    public int StargazersCount { get; set; }
    public int ForksCount { get; set; }
    public string DefaultBranch { get; set; } = "main";
    public string UpdatedAt { get; set; } = "";
}

public class GitHubCommit
{
    public string Sha { get; set; } = "";
    public string Message { get; set; } = "";
    public string AuthorName { get; set; } = "";
    public string Date { get; set; } = "";
    public string HtmlUrl { get; set; } = "";
}

public class CloudflareAccount
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string Name { get; set; } = "";
    public string Token { get; set; } = "";
    public string? Email { get; set; }
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("o");
}

public class CloudflareZone
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Status { get; set; } = "";
    public string AccountId { get; set; } = "";
    public string AccountName { get; set; } = "";
    public string PlanName { get; set; } = "Free";
    public List<string> NameServers { get; set; } = new();
}

public class DnsRecordItem
{
    public string Id { get; set; } = "";
    public string Type { get; set; } = "A";
    public string Name { get; set; } = "";
    public string Content { get; set; } = "";
    public bool Proxied { get; set; }
    public int Ttl { get; set; } = 1;
}

public class GSCAccount
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public string? Picture { get; set; }
    public string Token { get; set; } = "";
    public string? RefreshToken { get; set; }
    public long ExpiresAt { get; set; }
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("o");
}

public class GSCQueryMetric
{
    public string Query { get; set; } = "";
    public long Clicks { get; set; }
    public long Impressions { get; set; }
    public double Ctr { get; set; }
    public double Position { get; set; }
}

public class GSCPageMetric
{
    public string Page { get; set; } = "";
    public long Clicks { get; set; }
    public long Impressions { get; set; }
    public double Ctr { get; set; }
    public double Position { get; set; }
}

public class GSCProperty
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string AccountId { get; set; } = "";
    public string SiteUrl { get; set; } = "";
    public string Domain { get; set; } = "";
    public string PermissionLevel { get; set; } = "siteFullUser";
    public long Clicks { get; set; }
    public long Impressions { get; set; }
    public double Ctr { get; set; }
    public double Position { get; set; }
    public string? LastSyncAt { get; set; }
    public List<GSCQueryMetric> QueryMetrics { get; set; } = new();
    public List<GSCPageMetric> PageMetrics { get; set; } = new();
}

public class GAAccount
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string Name { get; set; } = "";
    public string Email { get; set; } = "";
    public string? Picture { get; set; }
    public string Token { get; set; } = "";
    public string? RefreshToken { get; set; }
    public long ExpiresAt { get; set; }
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("o");
}

public class GAProperty
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string PropertyId { get; set; } = "";
    public string MeasurementId { get; set; } = "N/A";
    public string? WebsiteUrl { get; set; }
    public string? AccountId { get; set; }
    public long ActiveUsers { get; set; }
    public long ScreenPageViews { get; set; }
    public long Sessions { get; set; }
    public long RealtimeUsers { get; set; }
    public string? LastSyncedAt { get; set; }
}

public class BingAccount
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string Name { get; set; } = "";
    public string ApiKey { get; set; } = "";
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("o");
}

public class BingSite
{
    public string Url { get; set; } = "";
    public bool IsVerified { get; set; }
    public string Role { get; set; } = "Administrator";
}

public class YandexAccount
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string Name { get; set; } = "";
    public string Token { get; set; } = "";
    public string CreatedAt { get; set; } = DateTime.UtcNow.ToString("o");
}

public class PageSpeedResult
{
    public string Domain { get; set; } = "";
    public int? PerformanceScore { get; set; }
    public int? SeoScore { get; set; }
    public int? AccessibilityScore { get; set; }
    public int? BestPracticesScore { get; set; }
    public string? Lcp { get; set; }
    public string? Fcp { get; set; }
    public string? Cls { get; set; }
    public string? Error { get; set; }
}

public class MetaAuditResult
{
    public string Domain { get; set; } = "";
    public string? Title { get; set; }
    public int TitleLength { get; set; }
    public string? Description { get; set; }
    public int DescLength { get; set; }
    public bool HasCanonical { get; set; }
    public bool HasSchema { get; set; }
    public bool HasOgImage { get; set; }
    public string? Error { get; set; }
}

public class SiteRobotsCheck
{
    public string Domain { get; set; } = "";
    public int RobotsStatus { get; set; }
    public int SitemapStatus { get; set; }
    public bool HasSitemapDirective { get; set; }
    public string? SitemapUrl { get; set; }
}

public class IndexNowHistoryItem
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..8];
    public string Domain { get; set; } = "";
    public int UrlCount { get; set; }
    public string Status { get; set; } = "success";
    public string Timestamp { get; set; } = DateTime.Now.ToString("HH:mm:ss dd/MM/yyyy");
}

public class AppStoreData
{
    public string? GitHubToken { get; set; }
    public GitHubUser? GitHubUser { get; set; }
    public List<GitHubRepo> GitHubRepos { get; set; } = new();
    public List<CloudflareAccount> CfAccounts { get; set; } = new();
    public List<CloudflareZone> CfZones { get; set; } = new();
    public List<GSCAccount> GscAccounts { get; set; } = new();
    public List<GSCProperty> GscProperties { get; set; } = new();
    public List<GAAccount> GaAccounts { get; set; } = new();
    public List<GAProperty> GaProperties { get; set; } = new();
    public List<BingAccount> BingAccounts { get; set; } = new();
    public List<BingSite> BingSites { get; set; } = new();
    public List<YandexAccount> YandexAccounts { get; set; } = new();
    public string GoogleApiKey { get; set; } = "";
    public string GoogleClientId { get; set; } = "";
    public string GoogleClientSecret { get; set; } = "";
    public Dictionary<string, string> IndexNowKeys { get; set; } = new();
    public List<IndexNowHistoryItem> IndexNowHistory { get; set; } = new();
}
