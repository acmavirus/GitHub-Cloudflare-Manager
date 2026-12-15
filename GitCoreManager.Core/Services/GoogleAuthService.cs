using System.Net.Http.Headers;
using System.Text.Json;
using System.Web;

namespace GitCoreManager.Core.Services;

public class GoogleAuthService
{
    public string ClientId { get; set; } = Environment.GetEnvironmentVariable("GOOGLE_CLIENT_ID") ?? "";
    public string ClientSecret { get; set; } = Environment.GetEnvironmentVariable("GOOGLE_CLIENT_SECRET") ?? "";

    private static readonly string[] Scopes =
    {
        "https://www.googleapis.com/auth/webmasters.readonly",
        "https://www.googleapis.com/auth/webmasters",
        "https://www.googleapis.com/auth/userinfo.email",
        "https://www.googleapis.com/auth/userinfo.profile",
        "https://www.googleapis.com/auth/analytics.readonly"
    };

    private readonly HttpClient _http;

    public GoogleAuthService(HttpClient? http = null)
    {
        _http = http ?? new HttpClient();
    }

    public string GetAuthUrl(string redirectUri = "http://localhost:5173")
    {
        if (string.IsNullOrWhiteSpace(ClientId))
            throw new InvalidOperationException("Chưa cấu hình Google OAuth Client ID.");

        var query = HttpUtility.ParseQueryString(string.Empty);
        query["client_id"] = ClientId;
        query["redirect_uri"] = redirectUri;
        query["response_type"] = "code";
        query["scope"] = string.Join(" ", Scopes);
        query["access_type"] = "offline";
        query["prompt"] = "consent";
        return $"https://accounts.google.com/o/oauth2/v2/auth?{query}";
    }

    public static string ExtractCode(string codeOrUrl)
    {
        var trimmed = codeOrUrl.Trim();
        if (trimmed.Contains("code="))
        {
            if (Uri.TryCreate(trimmed.StartsWith("http") ? trimmed : $"http://localhost?{trimmed}", UriKind.Absolute, out var uri))
            {
                var q = HttpUtility.ParseQueryString(uri.Query);
                var c = q["code"];
                if (!string.IsNullOrWhiteSpace(c)) return c;
            }
        }
        return trimmed;
    }

    public async Task<(string AccessToken, string? RefreshToken, int ExpiresIn, string Email, string Name, string? Picture)> CompleteAuthAsync(
        string codeOrUrl, string redirectUri = "http://localhost:5173")
    {
        var code = ExtractCode(codeOrUrl);
        if (string.IsNullOrWhiteSpace(code))
            throw new Exception("Mã xác thực không hợp lệ.");

        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["code"] = code,
            ["client_id"] = ClientId,
            ["client_secret"] = ClientSecret,
            ["redirect_uri"] = redirectUri,
            ["grant_type"] = "authorization_code"
        });

        var res = await _http.PostAsync("https://oauth2.googleapis.com/token", form);
        var json = await res.Content.ReadAsStringAsync();
        if (!res.IsSuccessStatusCode)
            throw new Exception($"Lỗi xác thực Google ({res.StatusCode}): {json}");

        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        var accessToken = root.GetProperty("access_token").GetString() ?? "";
        var refreshToken = root.TryGetProperty("refresh_token", out var rt) ? rt.GetString() : null;
        var expiresIn = root.TryGetProperty("expires_in", out var ei) ? ei.GetInt32() : 3600;

        using var userReq = new HttpRequestMessage(HttpMethod.Get, "https://www.googleapis.com/oauth2/v3/userinfo");
        userReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        var userRes = await _http.SendAsync(userReq);
        userRes.EnsureSuccessStatusCode();
        using var userDoc = JsonDocument.Parse(await userRes.Content.ReadAsStringAsync());
        var u = userDoc.RootElement;
        var email = u.TryGetProperty("email", out var em) ? em.GetString() ?? "" : "";
        var name = u.TryGetProperty("name", out var nm) ? nm.GetString() ?? email : email;
        var picture = u.TryGetProperty("picture", out var pic) ? pic.GetString() : null;

        return (accessToken, refreshToken, expiresIn, email, name, picture);
    }

    public async Task<(string AccessToken, int ExpiresIn)> RefreshTokenAsync(string refreshToken)
    {
        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = ClientId,
            ["client_secret"] = ClientSecret,
            ["refresh_token"] = refreshToken,
            ["grant_type"] = "refresh_token"
        });

        var res = await _http.PostAsync("https://oauth2.googleapis.com/token", form);
        var json = await res.Content.ReadAsStringAsync();
        if (!res.IsSuccessStatusCode)
            throw new Exception($"Lỗi làm mới token ({res.StatusCode}): {json}");

        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        return (
            root.GetProperty("access_token").GetString() ?? "",
            root.TryGetProperty("expires_in", out var ei) ? ei.GetInt32() : 3600
        );
    }
}
