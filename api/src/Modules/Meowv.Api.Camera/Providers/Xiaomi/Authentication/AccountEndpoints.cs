using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Camera.Providers.Xiaomi.Authentication;

internal static class AccountEndpoints
{
    internal static void MapAccountEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/camera/admin/session", Session)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("setup-ui")
            .WithSummary("读取小米账号登录状态。");

        endpoints.MapDelete("/camera/admin/session", ClearSession)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("xiaomi-bootstrap")
            .WithSummary("清除已保存的小米账号登录。");

        endpoints.MapPost("/camera/admin/session/login", Login)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("xiaomi-bootstrap")
            .WithSummary("使用小米账号密码登录，必要时转入验证码。");

        endpoints.MapPost("/camera/admin/session/{attemptId:guid}/verify", Verify)
            .RequireCors(ApiAuthorization.CorsPolicy)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("xiaomi-bootstrap")
            .WithSummary("提交短信或邮箱验证码完成登录。");
    }

    private static IResult Session([FromServices] XiaomiCredentialCache cache)
    {
        return Results.Ok(cache.TryLoad() is null ? XiaomiSetupResponse.LoginRequired() : XiaomiSetupResponse.Completed(true));
    }

    private static IResult ClearSession([FromServices] XiaomiCredentialCache cache, [FromServices] XiaomiCameraDirectoryService directory)
    {
        cache.Clear();
        directory.Invalidate();
        return Results.NoContent();
    }

    private static async Task<IResult> Login(HttpContext context, [FromBody] XiaomiSetupLoginRequest input, [FromServices] XiaomiAccountLoginFlow loginFlow, [FromServices] XiaomiCredentialCache cache, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(input.Username) || string.IsNullOrWhiteSpace(input.Password))
            return ApiProblems.Create(context, StatusCodes.Status400BadRequest, "invalid_input", "账号和密码不能为空。");
        try
        {
            var attempt = await loginFlow.StartAsync(input.Username, input.Password, input.Region ?? "cn", cancellationToken);
            if (!attempt.IsAuthenticated)
                return Results.Json(XiaomiSetupResponse.NeedsVerification(attempt.AttemptId!.Value, attempt.VerificationKind!, attempt.VerificationDestination),
                    XiaomiHttpJsonContext.Default.XiaomiSetupResponse, statusCode: StatusCodes.Status202Accepted);

            cache.Save(attempt.Credentials!);
            return Results.Ok(XiaomiSetupResponse.Completed(false));
        }
        catch (XiaomiCloudException exception)
        {
            return ApiProblems.Create(context, StatusCodes.Status400BadRequest, "xiaomi_login_failed", exception.Message);
        }
    }

    private static async Task<IResult> Verify(HttpContext context, [FromRoute] Guid attemptId, [FromBody] XiaomiSetupVerificationRequest input, [FromServices] XiaomiAccountLoginFlow loginFlow, [FromServices] XiaomiCredentialCache cache, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(input.Code))
            return ApiProblems.Create(context, StatusCodes.Status400BadRequest, "invalid_input", "验证码不能为空。");
        try
        {
            var attempt = await loginFlow.SubmitVerificationCodeAsync(attemptId, input.Code, cancellationToken);
            cache.Save(attempt.Credentials!);
            return Results.Ok(XiaomiSetupResponse.Completed(false));
        }
        catch (XiaomiCloudException exception)
        {
            return ApiProblems.Create(context, StatusCodes.Status400BadRequest, "xiaomi_login_failed", exception.Message);
        }
    }
}