using System.Net.Http.Headers;
using System.Text.Json;
using GitCoreManager.Core.Models;

namespace GitCoreManager.Core.Services;

public class GitHubApiService
{
    private readonly HttpClient _http;

    public GitHubApiService(HttpClient? http = null)
    {
        _http = http ?? new HttpClient();
        if (!_http.DefaultRequestHeaders.UserAgent.Any())
            _http.DefaultRequestHeaders.UserAgent.ParseAdd("GitCoreManager/1.0");
    }

    public async Task<GitHubUser> GetProfileAsync(string token)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, "https://api.github.com/user");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var res = await _http.SendAsync(req);
        res.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var root = doc.RootElement;
        return new GitHubUser
        {
            Id = root.GetProperty("id").GetInt64(),
            Login = root.GetProperty("login").GetString() ?? "",
            Name = root.TryGetProperty("name", out var n) ? n.GetString() : null,
            AvatarUrl = root.TryGetProperty("avatar_url", out var av) ? av.GetString() : null,
            HtmlUrl = root.TryGetProperty("html_url", out var hu) ? hu.GetString() : null,
            PublicRepos = root.TryGetProperty("public_repos", out var pr) ? pr.GetInt32() : 0,
            Followers = root.TryGetProperty("followers", out var fl) ? fl.GetInt32() : 0
        };
    }

    public async Task<List<GitHubRepo>> GetReposAsync(string token)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, "https://api.github.com/user/repos?per_page=100&sort=updated");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var res = await _http.SendAsync(req);
        res.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var list = new List<GitHubRepo>();
        foreach (var el in doc.RootElement.EnumerateArray())
        {
            list.Add(new GitHubRepo
            {
                Id = el.GetProperty("id").GetInt64(),
                Name = el.GetProperty("name").GetString() ?? "",
                FullName = el.GetProperty("full_name").GetString() ?? "",
                Private = el.TryGetProperty("private", out var pv) && pv.GetBoolean(),
                HtmlUrl = el.TryGetProperty("html_url", out var hu) ? hu.GetString() ?? "" : "",
                CloneUrl = el.TryGetProperty("clone_url", out var cu) ? cu.GetString() ?? "" : "",
                Description = el.TryGetProperty("description", out var d) ? d.GetString() : null,
                Language = el.TryGetProperty("language", out var l) ? l.GetString() : null,
                StargazersCount = el.TryGetProperty("stargazers_count", out var sc) ? sc.GetInt32() : 0,
                ForksCount = el.TryGetProperty("forks_count", out var fc) ? fc.GetInt32() : 0,
                DefaultBranch = el.TryGetProperty("default_branch", out var db) ? db.GetString() ?? "main" : "main",
                UpdatedAt = el.TryGetProperty("updated_at", out var ua) ? ua.GetString() ?? "" : ""
            });
        }
        return list;
    }

    public async Task<List<GitHubCommit>> GetCommitsAsync(string token, string fullName, int perPage = 25)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, $"https://api.github.com/repos/{fullName}/commits?per_page={perPage}");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        var res = await _http.SendAsync(req);
        res.EnsureSuccessStatusCode();
        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        var list = new List<GitHubCommit>();
        foreach (var el in doc.RootElement.EnumerateArray())
        {
            var commit = el.GetProperty("commit");
            var author = commit.GetProperty("author");
            list.Add(new GitHubCommit
            {
                Sha = el.GetProperty("sha").GetString() ?? "",
                Message = commit.GetProperty("message").GetString() ?? "",
                AuthorName = author.GetProperty("name").GetString() ?? "",
                Date = author.GetProperty("date").GetString() ?? "",
                HtmlUrl = el.TryGetProperty("html_url", out var hu) ? hu.GetString() ?? "" : ""
            });
        }
        return list;
    }
}
