using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Host.System.Authentication;

internal static class AccessCodeEndpoints
{
    extension(IEndpointRouteBuilder endpoints)
    {
        internal void MapAccessCodeEndpoints()
        {
            endpoints.MapPost("/setup/access-code", AccessCode)
                .RequireCors(ApiAuthorization.CorsPolicy)
                .RequireAuthorization(ApiAuthorization.ManagementPolicy)
                .RequireRateLimiting("setup-ui")
                .WithSummary("创建或读取当前通用授权码，重复调用返回同一个值。");

            endpoints.MapPost("/setup/access-code/rotate", Rotate)
                .RequireCors(ApiAuthorization.CorsPolicy)
                .RequireAuthorization(ApiAuthorization.ManagementPolicy)
                .RequireRateLimiting("api-auth")
                .WithSummary("轮换通用授权码，旧授权码立即失效。");
        }

        internal void MapSetupPage()
        {
            endpoints.MapGet("/setup", Setup)
                .AllowAnonymous()
                .WithSummary("服务初始化页面，用于写入管理密钥与通用授权码。");
        }
    }

    private static IResult Setup(HttpContext http)
    {
        http.Response.Headers.CacheControl = "no-store";
        return Results.Content(AuthSetupPage.Html, "text/html; charset=utf-8");
    }

    private static IResult AccessCode(HttpContext http, [FromServices] IAccessCodeService codes)
    {
        http.Response.Headers.CacheControl = "no-store";
        return Results.Json(new AccessCodeResponse(codes.CreateIfMissing()), AccessCodeJsonContext.Default.AccessCodeResponse);
    }

    private static IResult Rotate(HttpContext http, [FromServices] IAccessCodeService codes)
    {
        http.Response.Headers.CacheControl = "no-store";
        return Results.Json(new AccessCodeResponse(codes.Rotate()), AccessCodeJsonContext.Default.AccessCodeResponse);
    }
}