namespace Meowv.Api.Host.System.Setup;

internal static class SetupEndpoints
{
    extension(IEndpointRouteBuilder endpoints)
    {
        internal void MapSetupPage()
        {
            endpoints.MapGet("/setup", Page)
                .AllowAnonymous()
                .WithSummary("服务初始化页面，用于模块配置与用户授权。");
        }

        internal void MapSetupSession()
        {
            endpoints.MapGet("/setup/session", Verify)
                .RequireAuthorization(ApiAuthorization.ManagementPolicy)
                .WithSummary("校验平台管理密钥；供初始化页面确认会话可用。");
        }
    }

    private static IResult Page(HttpContext http)
    {
        http.Response.Headers.CacheControl = "no-store";
        return Results.Content(AuthSetupPage.Html, "text/html; charset=utf-8");
    }

    private static IResult Verify(HttpContext http)
    {
        http.Response.Headers.CacheControl = "no-store";
        return Results.NoContent();
    }
}