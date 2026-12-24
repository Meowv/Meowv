using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Identity.Authentication;

internal static class IdentityEndpoints
{
    internal static void MapIdentityEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/identity/email-challenges", Challenge)
            .RequireRateLimiting("identity-email")
            .WithMetadata(new RequestSizeLimitAttribute(4096))
            .WithMetadata(new EndpointAccessMetadata("匿名 + 同源"))
            .WithSummary("发送登录验证码。")
            .AllowAnonymous();

        endpoints.MapPost("/identity/sessions", Verify)
            .RequireRateLimiting("identity-auth")
            .WithMetadata(new RequestSizeLimitAttribute(4096))
            .WithMetadata(new EndpointAccessMetadata("匿名 + 同源"))
            .WithSummary("验证邮箱验证码并建立浏览器会话。")
            .AllowAnonymous();

        endpoints.MapDelete("/identity/sessions/current", Logout)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("identity-write")
            .WithSummary("撤销当前浏览器会话。");
    }

    private static async Task<IResult> Challenge(
        HttpContext http,
        [FromServices] IdentityService auth,
        [FromBody] EmailChallengeRequest? request,
        CancellationToken cancellationToken)
    {
        var result = await auth.IssueAsync(request?.Email, null, cancellationToken);
        return IdentityResults.From(result, http, challenge =>
            Results.Json(challenge, IdentityJson.Options, statusCode: StatusCodes.Status202Accepted));
    }

    private static async Task<IResult> Verify(
        HttpContext http,
        [FromServices] IdentityService auth,
        [FromBody] EmailVerificationRequest? request,
        CancellationToken cancellationToken)
    {
        var result = request is null ? null : await auth.VerifyAsync(request, null, cancellationToken);
        if (result?.Token is not { } token) return IdentityResults.InvalidCode(http);
        http.Response.Cookies.Append(UserAuthorization.CookieName(http), token, SessionCookie(IdentityService.SessionDuration));
        return Results.Json(UserProfileResponse.From(result.User), IdentityJson.Options);
    }

    private static async Task<IResult> Logout(
        HttpContext http,
        [FromServices] UserSessionService sessions,
        CancellationToken cancellationToken)
    {
        if (UserClaims.UserId(http.User) is { } userId && UserClaims.SessionHash(http.User) is { } hash)
            await sessions.RevokeCurrentAsync(userId, hash, cancellationToken);
        ClearSession(http.Response);
        return Results.NoContent();
    }

    internal static void ClearSession(HttpResponse response)
    {
        response.Cookies.Delete(UserAuthorization.CookieName(response.HttpContext), SessionCookie(null));
    }

    private static CookieOptions SessionCookie(TimeSpan? lifetime)
    {
        return new CookieOptions
        {
            HttpOnly = true, Secure = true, SameSite = SameSiteMode.Lax, Path = UserAuthorization.CookiePath,
            MaxAge = lifetime, IsEssential = true
        };
    }
}