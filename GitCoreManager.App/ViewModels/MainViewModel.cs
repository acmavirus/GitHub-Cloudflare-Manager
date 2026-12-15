using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.CompilerServices;
using GitCoreManager.Core.Models;
using GitCoreManager.Core.Services;

namespace GitCoreManager.App.ViewModels;

public class MainViewModel : INotifyPropertyChanged
{
    private readonly AppStorageService _storage = new();
    private readonly GitHubApiService _github = new();
    private readonly CloudflareApiService _cf = new();
    private readonly GoogleAuthService _googleAuth = new();
    private readonly GscApiService _gsc;
    private readonly Ga4ApiService _ga4;
    private readonly SeoToolsService _seo = new();

    private AppStoreData _store = new();
    private string _activeView = "gsc";
    private string _statusMessage = "Sẵn sàng.";
    private bool _isBusy;

    public event PropertyChangedEventHandler? PropertyChanged;

    public MainViewModel()
    {
        _gsc = new GscApiService(_googleAuth);
        _ga4 = new Ga4ApiService(_googleAuth);
    }

    public string ActiveView
    {
        get => _activeView;
        set { _activeView = value; OnPropertyChanged(); OnPropertyChanged(nameof(ActiveViewTitle)); }
    }

    public string ActiveViewTitle => ActiveView switch
    {
        "github" => "GitHub Repositories",
        "github-commits" => "GitHub Commits",
        "cf-domains" => "Cloudflare DNS",
        "seo-overview" => "Tổng quan SEO",
        "gsc" => "Google Search Console",
        "bing" => "Bing Webmaster",
        "yandex" => "Yandex Webmaster",
        "ga-manager" => "Google Analytics 4",
        "indexing-hub" => "Indexing (IndexNow)",
        "sitemap-robots" => "Sitemap & Robots",
        "pagespeed-hub" => "PageSpeed & Vitals",
        "meta-auditor" => "Schema & Meta Tags",
        "settings" => "Cài đặt & Tài khoản",
        _ => "GitCore Manager"
    };

    public string StatusMessage
    {
        get => _statusMessage;
        set { _statusMessage = value; OnPropertyChanged(); }
    }

    public bool IsBusy
    {
        get => _isBusy;
        set { _isBusy = value; OnPropertyChanged(); }
    }

    public ObservableCollection<GitHubRepo> Repos { get; } = new();
    public ObservableCollection<GitHubCommit> Commits { get; } = new();
    public ObservableCollection<CloudflareZone> Zones { get; } = new();
    public ObservableCollection<GSCProperty> GscProperties { get; } = new();
    public ObservableCollection<GAProperty> GaProperties { get; } = new();
    public ObservableCollection<BingSite> BingSites { get; } = new();
    public ObservableCollection<IndexNowHistoryItem> IndexNowHistory { get; } = new();

    private GSCProperty? _selectedGscProperty;
    public GSCProperty? SelectedGscProperty
    {
        get => _selectedGscProperty;
        set { _selectedGscProperty = value; OnPropertyChanged(); OnPropertyChanged(nameof(SelectedGscKeywordsText)); }
    }

    public string SelectedGscKeywordsText =>
        SelectedGscProperty == null
            ? ""
            : string.Join(Environment.NewLine, SelectedGscProperty.QueryMetrics.Select(q => q.Query));

    private GAProperty? _selectedGaProperty;
    public GAProperty? SelectedGaProperty
    {
        get => _selectedGaProperty;
        set { _selectedGaProperty = value; OnPropertyChanged(); OnPropertyChanged(nameof(SelectedGaGtagCode)); }
    }

    public string SelectedGaGtagCode => SelectedGaProperty == null
        ? ""
        : $"<!-- Google tag (gtag.js) -->\n<script async src=\"https://www.googletagmanager.com/gtag/js?id={SelectedGaProperty.MeasurementId}\"></script>\n<script>\n  window.dataLayer = window.dataLayer || [];\n  function gtag(){{dataLayer.push(arguments);}}\n  gtag('js', new Date());\n  gtag('config', '{SelectedGaProperty.MeasurementId}');\n</script>";

    // Settings inputs
    public string GitHubTokenInput { get => _store.GitHubToken ?? ""; set { _store.GitHubToken = value; OnPropertyChanged(); } }
    public string GoogleApiKeyInput { get => _store.GoogleApiKey; set { _store.GoogleApiKey = value; OnPropertyChanged(); } }
    public string GoogleClientIdInput { get => _store.GoogleClientId; set { _store.GoogleClientId = value; _googleAuth.ClientId = value; OnPropertyChanged(); } }
    public string GoogleClientSecretInput { get => _store.GoogleClientSecret; set { _store.GoogleClientSecret = value; _googleAuth.ClientSecret = value; OnPropertyChanged(); } }
    public string CfTokenInput { get; set; } = "";
    public string CfNameInput { get; set; } = "Cloudflare";
    public string BingKeyInput { get; set; } = "";
    public string GoogleOAuthCodeInput { get; set; } = "";

    // Tool inputs
    public string ToolDomainInput { get; set; } = "";
    public string IndexNowUrlsInput { get; set; } = "";
    public string ToolResultText { get; set; } = "";

    public string StatsSummary =>
        $"Repos: {Repos.Count}  •  DNS: {Zones.Count}  •  GSC: {GscProperties.Count}  •  GA4: {GaProperties.Count}";

    public async Task InitializeAsync()
    {
        _store = await _storage.LoadAsync();
        if (!string.IsNullOrWhiteSpace(_store.GoogleClientId)) _googleAuth.ClientId = _store.GoogleClientId;
        if (!string.IsNullOrWhiteSpace(_store.GoogleClientSecret)) _googleAuth.ClientSecret = _store.GoogleClientSecret;
        SyncCollectionsFromStore();
        StatusMessage = $"Đã tải dữ liệu cục bộ ({GscProperties.Count} website GSC, {GaProperties.Count} GA4).";
    }

    private void SyncCollectionsFromStore()
    {
        Repos.Clear();
        foreach (var r in _store.GitHubRepos) Repos.Add(r);

        Zones.Clear();
        foreach (var z in _store.CfZones) Zones.Add(z);

        GscProperties.Clear();
        foreach (var p in _store.GscProperties) GscProperties.Add(p);
        if (SelectedGscProperty == null && GscProperties.Count > 0) SelectedGscProperty = GscProperties[0];

        GaProperties.Clear();
        foreach (var g in _store.GaProperties) GaProperties.Add(g);
        if (SelectedGaProperty == null && GaProperties.Count > 0) SelectedGaProperty = GaProperties[0];

        BingSites.Clear();
        foreach (var b in _store.BingSites) BingSites.Add(b);

        IndexNowHistory.Clear();
        foreach (var h in _store.IndexNowHistory) IndexNowHistory.Add(h);

        OnPropertyChanged(nameof(GitHubTokenInput));
        OnPropertyChanged(nameof(GoogleApiKeyInput));
        OnPropertyChanged(nameof(GoogleClientIdInput));
        OnPropertyChanged(nameof(GoogleClientSecretInput));
        OnPropertyChanged(nameof(StatsSummary));
    }

    public async Task SaveStoreAsync() => await _storage.SaveAsync(_store);

    public async Task SyncGitHubAsync()
    {
        if (string.IsNullOrWhiteSpace(_store.GitHubToken))
        {
            StatusMessage = "Vui lòng nhập GitHub Token trong phần Cài đặt.";
            return;
        }
        IsBusy = true;
        StatusMessage = "Đang đồng bộ GitHub Repositories...";
        try
        {
            _store.GitHubUser = await _github.GetProfileAsync(_store.GitHubToken);
            _store.GitHubRepos = await _github.GetReposAsync(_store.GitHubToken);
            await SaveStoreAsync();
            SyncCollectionsFromStore();
            StatusMessage = $"Đã đồng bộ {_store.GitHubRepos.Count} repository từ GitHub.";
        }
        catch (Exception ex) { StatusMessage = $"Lỗi GitHub: {ex.Message}"; }
        finally { IsBusy = false; }
    }

    public async Task LoadCommitsAsync(GitHubRepo? repo)
    {
        if (repo == null || string.IsNullOrWhiteSpace(_store.GitHubToken)) return;
        IsBusy = true;
        StatusMessage = $"Đang tải commits của {repo.FullName}...";
        try
        {
            var list = await _github.GetCommitsAsync(_store.GitHubToken, repo.FullName);
            Commits.Clear();
            foreach (var c in list) Commits.Add(c);
            StatusMessage = $"Đã tải {list.Count} commit gần nhất.";
        }
        catch (Exception ex) { StatusMessage = $"Lỗi tải commits: {ex.Message}"; }
        finally { IsBusy = false; }
    }

    public async Task AddCloudflareAccountAndSyncAsync()
    {
        if (string.IsNullOrWhiteSpace(CfTokenInput)) return;
        IsBusy = true;
        StatusMessage = "Đang đồng bộ Cloudflare Zones...";
        try
        {
            var acc = new CloudflareAccount { Name = string.IsNullOrWhiteSpace(CfNameInput) ? "Cloudflare" : CfNameInput.Trim(), Token = CfTokenInput.Trim() };
            var zones = await _cf.GetZonesAsync(acc.Token, acc.Name);
            _store.CfAccounts.Add(acc);
            foreach (var z in zones)
            {
                if (_store.CfZones.All(x => x.Id != z.Id)) _store.CfZones.Add(z);
            }
            CfTokenInput = "";
            OnPropertyChanged(nameof(CfTokenInput));
            await SaveStoreAsync();
            SyncCollectionsFromStore();
            StatusMessage = $"Đã thêm Cloudflare và đồng bộ {zones.Count} tên miền.";
        }
        catch (Exception ex) { StatusMessage = $"Lỗi Cloudflare: {ex.Message}"; }
        finally { IsBusy = false; }
    }

    public void OpenGoogleOAuthInBrowser()
    {
        try
        {
            OpenUrl(_googleAuth.GetAuthUrl());
            StatusMessage = "Đã mở trang đăng nhập Google trong trình duyệt. Hãy dán URL callback/code vào ô xác thực.";
        }
        catch (Exception ex)
        {
            StatusMessage = ex.Message;
        }
    }

    public async Task CompleteGoogleAuthForGscAsync()
    {
        if (string.IsNullOrWhiteSpace(GoogleOAuthCodeInput)) return;
        IsBusy = true;
        StatusMessage = "Đang xác thực Google Search Console...";
        try
        {
            var (access, refresh, exp, email, name, pic) = await _googleAuth.CompleteAuthAsync(GoogleOAuthCodeInput);
            var acc = new GSCAccount
            {
                Name = name,
                Email = email,
                Picture = pic,
                Token = access,
                RefreshToken = refresh,
                ExpiresAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + exp * 1000L
            };
            _store.GscAccounts.RemoveAll(a => a.Email == email);
            _store.GscAccounts.Add(acc);

            var sites = await _gsc.GetSitesAsync(access);
            foreach (var (siteUrl, perm) in sites)
            {
                var domain = siteUrl.Replace("https://", "").Replace("http://", "").Replace("sc-domain:", "").TrimEnd('/');
                if (_store.GscProperties.All(p => !string.Equals(p.Domain, domain, StringComparison.OrdinalIgnoreCase)))
                {
                    _store.GscProperties.Add(new GSCProperty
                    {
                        AccountId = acc.Id,
                        SiteUrl = siteUrl,
                        Domain = domain,
                        PermissionLevel = perm
                    });
                }
            }
            GoogleOAuthCodeInput = "";
            OnPropertyChanged(nameof(GoogleOAuthCodeInput));
            await SaveStoreAsync();
            SyncCollectionsFromStore();
            StatusMessage = $"Đã kết nối {email} và nạp {sites.Count} website Search Console.";
        }
        catch (Exception ex) { StatusMessage = $"Lỗi xác thực GSC: {ex.Message}"; }
        finally { IsBusy = false; }
    }

    public async Task SyncSelectedGscPropertyAsync()
    {
        if (SelectedGscProperty == null) return;
        var acc = _store.GscAccounts.FirstOrDefault(a => a.Id == SelectedGscProperty.AccountId) ?? _store.GscAccounts.FirstOrDefault();
        if (acc == null) { StatusMessage = "Chưa có tài khoản Google Search Console."; return; }

        IsBusy = true;
        StatusMessage = $"Đang đồng bộ 28 ngày cho {SelectedGscProperty.Domain}...";
        try
        {
            var token = await _gsc.EnsureValidTokenAsync(acc);
            var (clicks, impr, ctr, pos, queries, pages) = await _gsc.GetPerformance28DaysAsync(token, SelectedGscProperty.SiteUrl);
            SelectedGscProperty.Clicks = clicks;
            SelectedGscProperty.Impressions = impr;
            SelectedGscProperty.Ctr = ctr;
            SelectedGscProperty.Position = pos;
            SelectedGscProperty.QueryMetrics = queries;
            SelectedGscProperty.PageMetrics = pages;
            SelectedGscProperty.LastSyncAt = DateTime.UtcNow.ToString("o");
            await SaveStoreAsync();
            OnPropertyChanged(nameof(SelectedGscProperty));
            OnPropertyChanged(nameof(SelectedGscKeywordsText));
            StatusMessage = $"Đã đồng bộ {SelectedGscProperty.Domain}: {clicks} clicks, {queries.Count} từ khóa.";
        }
        catch (Exception ex) { StatusMessage = $"Lỗi đồng bộ GSC: {ex.Message}"; }
        finally { IsBusy = false; }
    }

    public async Task CompleteGoogleAuthForGa4Async()
    {
        if (string.IsNullOrWhiteSpace(GoogleOAuthCodeInput)) return;
        IsBusy = true;
        StatusMessage = "Đang xác thực Google Analytics 4...";
        try
        {
            var (access, refresh, exp, email, name, pic) = await _googleAuth.CompleteAuthAsync(GoogleOAuthCodeInput);
            var acc = new GAAccount
            {
                Name = name,
                Email = email,
                Picture = pic,
                Token = access,
                RefreshToken = refresh,
                ExpiresAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + exp * 1000L
            };
            _store.GaAccounts.RemoveAll(a => a.Email == email);
            _store.GaAccounts.Add(acc);
            var props = await _ga4.SyncAllPropertiesAsync(acc);
            foreach (var p in props)
            {
                _store.GaProperties.RemoveAll(x => x.PropertyId == p.PropertyId);
                _store.GaProperties.Add(p);
            }
            GoogleOAuthCodeInput = "";
            OnPropertyChanged(nameof(GoogleOAuthCodeInput));
            await SaveStoreAsync();
            SyncCollectionsFromStore();
            StatusMessage = $"Đã kết nối GA4 ({email}) và đồng bộ {props.Count} properties.";
        }
        catch (Exception ex) { StatusMessage = $"Lỗi GA4: {ex.Message}"; }
        finally { IsBusy = false; }
    }

    public async Task SyncAllGa4Async()
    {
        if (_store.GaAccounts.Count == 0) { StatusMessage = "Chưa kết nối tài khoản Google Analytics 4."; return; }
        IsBusy = true;
        StatusMessage = "Đang đồng bộ toàn bộ Google Analytics 4...";
        try
        {
            var total = 0;
            foreach (var acc in _store.GaAccounts)
            {
                var props = await _ga4.SyncAllPropertiesAsync(acc);
                foreach (var p in props)
                {
                    _store.GaProperties.RemoveAll(x => x.PropertyId == p.PropertyId);
                    _store.GaProperties.Add(p);
                    total++;
                }
            }
            await SaveStoreAsync();
            SyncCollectionsFromStore();
            StatusMessage = $"Đã đồng bộ {total} thuộc tính GA4.";
        }
        catch (Exception ex) { StatusMessage = $"Lỗi đồng bộ GA4: {ex.Message}"; }
        finally { IsBusy = false; }
    }

    public async Task SyncBingAsync()
    {
        if (string.IsNullOrWhiteSpace(BingKeyInput)) return;
        IsBusy = true;
        StatusMessage = "Đang tải danh sách website Bing Webmaster...";
        try
        {
            var sites = await _seo.GetBingSitesAsync(BingKeyInput.Trim());
            _store.BingAccounts.Add(new BingAccount { Name = "Bing", ApiKey = BingKeyInput.Trim() });
            _store.BingSites = sites;
            await SaveStoreAsync();
            SyncCollectionsFromStore();
            StatusMessage = $"Đã đồng bộ {sites.Count} website từ Bing Webmaster.";
        }
        catch (Exception ex) { StatusMessage = $"Lỗi Bing: {ex.Message}"; }
        finally { IsBusy = false; }
    }

    public async Task RunSeoToolAsync(string mode)
    {
        if (string.IsNullOrWhiteSpace(ToolDomainInput)) return;
        var domain = ToolDomainInput.Replace("https://", "").Replace("http://", "").TrimEnd('/');
        IsBusy = true;
        StatusMessage = $"Đang chạy {mode} cho {domain}...";
        try
        {
            if (mode == "robots")
            {
                var r = await _seo.CheckRobotsAndSitemapAsync(domain);
                ToolResultText = $"Domain: {r.Domain}\nrobots.txt HTTP: {r.RobotsStatus}\nSitemap HTTP: {r.SitemapStatus}\nKhai báo Sitemap: {(r.HasSitemapDirective ? "Có" : "Không")}\nURL: {r.SitemapUrl}";
            }
            else if (mode == "pagespeed")
            {
                var ps = await _seo.RunPageSpeedAsync(domain, _store.GoogleApiKey);
                ToolResultText = ps.Error != null
                    ? $"Lỗi PageSpeed: {ps.Error}"
                    : $"Domain: {ps.Domain}\nPerformance: {ps.PerformanceScore}/100 | SEO: {ps.SeoScore}/100\nAccessibility: {ps.AccessibilityScore}/100 | Best Practices: {ps.BestPracticesScore}/100\nLCP: {ps.Lcp} | FCP: {ps.Fcp} | CLS: {ps.Cls}";
            }
            else if (mode == "meta")
            {
                var m = await _seo.AuditMetaAndSchemaAsync(domain);
                ToolResultText = m.Error != null
                    ? $"Lỗi Meta Audit: {m.Error}"
                    : $"Domain: {m.Domain}\nTitle ({m.TitleLength} ký tự): {m.Title}\nDescription ({m.DescLength} ký tự): {m.Description}\nCanonical: {(m.HasCanonical ? "Có" : "Thiếu")} | Schema JSON-LD: {(m.HasSchema ? "Có" : "Thiếu")} | OG Image: {(m.HasOgImage ? "Có" : "Thiếu")}";
            }
            else if (mode == "indexnow")
            {
                var urls = IndexNowUrlsInput.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList();
                if (urls.Count == 0) urls.Add($"https://{domain}/");
                var key = _store.IndexNowKeys.GetValueOrDefault(domain, Guid.NewGuid().ToString("N"));
                _store.IndexNowKeys[domain] = key;
                var ok = await _seo.PushIndexNowAsync(domain, key, urls);
                _store.IndexNowHistory.Insert(0, new IndexNowHistoryItem { Domain = domain, UrlCount = urls.Count, Status = ok ? "success" : "failed" });
                await SaveStoreAsync();
                SyncCollectionsFromStore();
                ToolResultText = ok ? $"Đã đẩy {urls.Count} URL lên IndexNow thành công." : "Đẩy IndexNow thất bại (kiểm tra file key trên host).";
            }
            OnPropertyChanged(nameof(ToolResultText));
            StatusMessage = $"Hoàn tất {mode} cho {domain}.";
        }
        catch (Exception ex) { StatusMessage = $"Lỗi {mode}: {ex.Message}"; }
        finally { IsBusy = false; }
    }

    public static void OpenUrl(string url)
    {
        try
        {
            Process.Start(new ProcessStartInfo { FileName = url, UseShellExecute = true });
        }
        catch { }
    }

    private void OnPropertyChanged([CallerMemberName] string? name = null) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
}
