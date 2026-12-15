using Avalonia.Controls;
using Avalonia.Interactivity;
using Avalonia.Platform.Storage;
using GitCoreManager.App.ViewModels;

namespace GitCoreManager.App.Views;

public partial class MainWindow : Window
{
    private readonly MainViewModel _vm = new();

    public MainWindow()
    {
        InitializeComponent();
        DataContext = _vm;
        Opened += async (_, _) => await _vm.InitializeAsync();
    }

    private void OnNavClick(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button btn || btn.Tag is not string view) return;
        _vm.ActiveView = view;

        ViewGsc.IsVisible = view is "gsc" or "seo-overview" or "bing";
        ViewGa4.IsVisible = view == "ga-manager";
        ViewGitHub.IsVisible = view is "github" or "github-commits";
        ViewCloudflare.IsVisible = view == "cf-domains";
        ViewTools.IsVisible = view is "indexing-hub" or "sitemap-robots" or "pagespeed-hub" or "meta-auditor";
        ViewSettings.IsVisible = view == "settings";
    }

    private async void OnSyncGitHubClick(object? sender, RoutedEventArgs e) => await _vm.SyncGitHubAsync();
    private async void OnSyncGa4Click(object? sender, RoutedEventArgs e) => await _vm.SyncAllGa4Async();
    private void OnOpenGoogleAuthClick(object? sender, RoutedEventArgs e) => _vm.OpenGoogleOAuthInBrowser();
    private async void OnAuthGscClick(object? sender, RoutedEventArgs e) => await _vm.CompleteGoogleAuthForGscAsync();
    private async void OnAuthGa4Click(object? sender, RoutedEventArgs e) => await _vm.CompleteGoogleAuthForGa4Async();
    private async void OnSyncGscPropClick(object? sender, RoutedEventArgs e) => await _vm.SyncSelectedGscPropertyAsync();
    private async void OnAddCfClick(object? sender, RoutedEventArgs e) => await _vm.AddCloudflareAccountAndSyncAsync();
    private async void OnSyncBingClick(object? sender, RoutedEventArgs e) => await _vm.SyncBingAsync();

    private async void OnSaveSettingsClick(object? sender, RoutedEventArgs e)
    {
        await _vm.SaveStoreAsync();
        _vm.StatusMessage = "Đã lưu cấu hình vào bộ nhớ cục bộ.";
    }

    private async void OnRunToolClick(object? sender, RoutedEventArgs e)
    {
        if (sender is Button btn && btn.Tag is string mode)
            await _vm.RunSeoToolAsync(mode);
    }

    private void OnVisitSiteClick(object? sender, RoutedEventArgs e)
    {
        if (_vm.SelectedGscProperty != null)
            MainViewModel.OpenUrl($"https://{_vm.SelectedGscProperty.Domain}");
    }

    private void OnKtSeoClick(object? sender, RoutedEventArgs e)
    {
        if (_vm.SelectedGscProperty != null)
            MainViewModel.OpenUrl($"https://www.google.com/search?q={Uri.EscapeDataString($"site:{_vm.SelectedGscProperty.Domain}")}");
    }

    private async void OnCopyKeywordsClick(object? sender, RoutedEventArgs e)
    {
        if (string.IsNullOrWhiteSpace(_vm.SelectedGscKeywordsText) || Clipboard == null) return;
        await Clipboard.SetTextAsync(_vm.SelectedGscKeywordsText);
        _vm.StatusMessage = "Đã sao chép danh sách từ khóa vào clipboard.";
    }

    private async void OnSaveKeywordsTxtClick(object? sender, RoutedEventArgs e)
    {
        if (string.IsNullOrWhiteSpace(_vm.SelectedGscKeywordsText)) return;
        var file = await StorageProvider.SaveFilePickerAsync(new FilePickerSaveOptions
        {
            Title = "Lưu danh sách từ khóa",
            SuggestedFileName = $"keywords-{_vm.SelectedGscProperty?.Domain ?? "gsc"}.txt",
            DefaultExtension = "txt"
        });
        if (file == null) return;
        await using var stream = await file.OpenWriteAsync();
        await using var writer = new StreamWriter(stream);
        await writer.WriteAsync(_vm.SelectedGscKeywordsText);
        _vm.StatusMessage = $"Đã lưu file từ khóa: {file.Name}";
    }

    private async void OnCopyGtagClick(object? sender, RoutedEventArgs e)
    {
        if (string.IsNullOrWhiteSpace(_vm.SelectedGaGtagCode) || Clipboard == null) return;
        await Clipboard.SetTextAsync(_vm.SelectedGaGtagCode);
        _vm.StatusMessage = "Đã sao chép mã gtag.js vào clipboard.";
    }
}
