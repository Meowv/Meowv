using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Data.Sqlite;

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
        catch (Exception error) when (IsUnavailable(error))
        {
            // 方案未注册、模块禁用或身份存储故障时明确降级，不让匿名请求整体失败。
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

    /// <summary>只降级可预期的身份存储/注册故障；其他异常继续上抛，避免掩盖程序错误。</summary>
    private static bool IsUnavailable(Exception error)
    {
        return error is InvalidOperationException or NotSupportedException or ObjectDisposedException
            or SqliteException or ApiDatabaseSchemaException;
    }
}