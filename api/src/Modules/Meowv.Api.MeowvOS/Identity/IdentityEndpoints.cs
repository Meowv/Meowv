using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.MeowvOS.Identity;

internal static class IdentityEndpoints
{
    internal static void MapIdentityEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/os/identity/email-challenges", Challenge)
            .RequireRateLimiting("os-email")
            .WithMetadata(new RequestSizeLimitAttribute(4096))
            .WithSummary("发送登录验证码。")
            .AllowAnonymous();

        endpoints.MapPost("/os/identity/sessions", Verify)
            .RequireRateLimiting("os-auth")
            .WithMetadata(new RequestSizeLimitAttribute(4096))
            .WithSummary("验证邮箱验证码并建立浏览器会话。")
            .AllowAnonymous();

        endpoints.MapDelete("/os/identity/sessions/current", Logout)
            .RequireAuthorization(Policies.User)
            .RequireRateLimiting("os-write")
            .WithSummary("撤销当前浏览器会话。");
    }

    private static async Task<IResult> Challenge(
        HttpContext http,
        [FromServices] IdentityService auth,
        [FromBody] EmailChallengeRequest? request,
        CancellationToken cancellationToken)
    {
        var result = await auth.IssueAsync(request?.Email, null, cancellationToken);
        return MeowvOSResults.From(result, http, challenge =>
            Results.Json(challenge, IdentityJson.Options, statusCode: StatusCodes.Status202Accepted));
    }

    private static async Task<IResult> Verify(
        HttpContext http,
        [FromServices] IdentityService auth,
        [FromBody] EmailVerificationRequest? request,
        CancellationToken cancellationToken)
    {
        var result = request is null ? null : await auth.VerifyAsync(request, null, cancellationToken);
        if (result?.Token is not { } token)
            return InvalidCode(http);
        http.Response.Cookies.Append(Policies.Cookie, token, SessionCookie(IdentityService.SessionDuration));
        return Results.Json(UserProfileResponse.From(result.User), IdentityJson.Options);
    }

    private static async Task<IResult> Logout(
        HttpContext http,
        [FromServices] IIdentityStore store,
        [FromServices] TimeProvider clock,
        CancellationToken cancellationToken)
    {
        if (CurrentUser.SessionHash(http.User) is { } hash)
            await store.RevokeSessionAsync(hash, clock.GetUtcNow(), cancellationToken);
        ClearSession(http.Response);
        return Results.NoContent();
    }

    internal static void ClearSession(HttpResponse response)
    {
        response.Cookies.Delete(Policies.Cookie, SessionCookie(null));
    }

    internal static IResult InvalidCode(HttpContext context)
    {
        return MeowvOSResults.Error(400, "验证码无效或已过期。", "invalid_code", context);
    }

    private static CookieOptions SessionCookie(TimeSpan? lifetime)
    {
        return new CookieOptions
        {
            HttpOnly = true, Secure = true, SameSite = SameSiteMode.Lax, Path = Policies.CookiePath,
            MaxAge = lifetime, IsEssential = true
        };
    }
}