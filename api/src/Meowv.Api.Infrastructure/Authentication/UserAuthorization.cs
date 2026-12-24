namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>平台用户身份的唯一认证方案、策略、Cookie 与切换头名称。</summary>
public static class UserAuthorization
{
    public const string Scheme = "UserSession";
    public const string Policy = "AuthenticatedUser";
    public const string SessionClaim = "meowv_session";
    public const string CookiePath = "/api";

    // WebKit 在 HTTP localhost 下不回传带 __Secure- 前缀的 Cookie。
    public static string CookieName(HttpContext context)
    {
        var request = context.Request;
        return !request.IsHttps && string.Equals(request.Host.Host, "localhost", StringComparison.OrdinalIgnoreCase)
                                && context.RequestServices.GetRequiredService<IHostEnvironment>().IsDevelopment()
            ? "meowv_session"
            : "__Secure-meowv_session";
    }

    /// <summary>仅用于检测账户切换，不是认证凭据。</summary>
    public const string SwitchHeader = "X-Meowv-User";
}