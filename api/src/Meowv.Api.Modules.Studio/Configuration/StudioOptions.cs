namespace Meowv.Api.Modules.Studio.Configuration;

public sealed class StudioOptions
{
    public const string SectionName = "Modules:Studio";

    public bool Enabled { get; set; } = true;

    public bool RegistrationEnabled { get; set; }

    public bool RequireEmailVerification { get; set; } = true;

    public string Issuer { get; set; } = "Studio";

    public string Audience { get; set; } = "Studio";

    public int TokenDays { get; set; } = 30;

    public int EmailVerifyHours { get; set; } = 24;

    public int PasswordResetMinutes { get; set; } = 5;

    public string PublicBaseUrl { get; set; } = string.Empty;

    public string AvatarDirectory { get; set; } = "studio/user-assets";

    public int AvatarMaxBytes { get; set; } = 2 * 1024 * 1024;

    public int DispatcherIntervalSeconds { get; set; } = 15;

    public int DispatcherMaxAttempts { get; set; } = 5;

    public string EmailLink(string path, string token)
    {
        var baseUrl = string.IsNullOrWhiteSpace(PublicBaseUrl)
            ? "http://localhost:4002"
            : PublicBaseUrl.Trim().TrimEnd('/');
        if (ValidatePublicBaseUrl(baseUrl) is { } error)
            throw new InvalidOperationException(error);
        return $"{baseUrl}/{path}?token={Uri.EscapeDataString(token)}";
    }

    public static string? ValidatePublicBaseUrl(string value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        if (!Uri.TryCreate(value.Trim(), UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
            !string.IsNullOrEmpty(uri.UserInfo) ||
            uri.Query.Length > 0 ||
            uri.Fragment.Length > 0)
            return "Modules:Studio:PublicBaseUrl 必须是有效的 HTTP(S) 站点根地址，且不能包含凭据、查询参数或片段。";
        return null;
    }
}