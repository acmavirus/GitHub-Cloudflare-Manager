using System.Text.Json;
using GitCoreManager.Core.Models;

namespace GitCoreManager.Core.Services;

public class AppStorageService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNameCaseInsensitive = true
    };

    private readonly string _storePath;

    public AppStorageService()
    {
        var appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        var dir = Path.Combine(appData, "GitCoreManager");
        Directory.CreateDirectory(dir);
        _storePath = Path.Combine(dir, "store.json");
    }

    public async Task<AppStoreData> LoadAsync()
    {
        if (!File.Exists(_storePath))
            return new AppStoreData();

        try
        {
            var json = await File.ReadAllTextAsync(_storePath);
            return JsonSerializer.Deserialize<AppStoreData>(json, JsonOptions) ?? new AppStoreData();
        }
        catch
        {
            return new AppStoreData();
        }
    }

    public async Task SaveAsync(AppStoreData data)
    {
        var json = JsonSerializer.Serialize(data, JsonOptions);
        await File.WriteAllTextAsync(_storePath, json);
    }
}
