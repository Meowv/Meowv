using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;

namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>
///     通过 <see cref="UserAuthorization.Scheme" /> 读取可选身份。方案由 Identity 模块注册；
///     未注册或存储故障时返回 <see cref="UserSessionState.Unavailable" />，不升级权限。
/// </summary>
public sealed class UserSessionAccessor : IUserSessionAccessor
{
    private static readonly object CacheKey = new();

    public async Task<UserSession> ResolveAsync(HttpContext context, CancellationToken cancellationToken = default)
    {
        if (context.Items.TryGetValue(CacheKey, out var cached) && cached is UserSession known) return known;

        var session = await AuthenticateAsync(context);
        context.Items[CacheKey] = session;
        return session;
    }

    private static async Task<UserSession> AuthenticateAsync(HttpContext context)
    {
        AuthenticateResult result;
        try
        {
            result = await context.AuthenticateAsync(UserAuthorization.Scheme);
        }
        catch (Exception error) when (error is InvalidOperationException or NotSupportedException)
        {
            // 方案未注册（Identity 禁用或初始化失败）时明确降级，不让匿名请求整体失败。
            return UserSession.Unavailable;
        }

        if (result is { Succeeded: true, Principal: { } principal })
        {
            var raw = principal.FindFirstValue(ClaimTypes.NameIdentifier);
            var hash = principal.FindFirstValue(UserAuthorization.SessionClaim);
            return Guid.TryParse(raw, out var userId) && hash is { Length: > 0 }
                ? new UserSession(UserSessionState.Authenticated, new UserIdentity(userId, hash))
                : UserSession.Unavailable;
        }

        return result.Failure switch
        {
            null => UserSession.Anonymous,
            UserSessionUnavailableException => UserSession.Unavailable,
            _ => UserSession.Invalid
        };
    }
}