namespace Meowv.Api.Identity.Http;

internal static class IdentityResults
{
    public static IResult From<T>(OperationResult<T> result, HttpContext context, Func<T, IResult>? onSuccess = null)
    {
        if (result.Ok)
            return onSuccess is not null ? onSuccess(result.Value!) : Results.NoContent();

        var status = result.ErrorCode switch
        {
            IdentityErrors.Validation => StatusCodes.Status400BadRequest,
            IdentityErrors.Unauthorized => StatusCodes.Status401Unauthorized,
            IdentityErrors.Forbidden => StatusCodes.Status403Forbidden,
            IdentityErrors.NotFound => StatusCodes.Status404NotFound,
            IdentityErrors.Throttled => StatusCodes.Status429TooManyRequests,
            IdentityErrors.EmailDeliveryFailed => StatusCodes.Status503ServiceUnavailable,
            IdentityErrors.PayloadTooLarge => StatusCodes.Status413PayloadTooLarge,
            _ => StatusCodes.Status400BadRequest
        };

        return Error(status, result.ErrorMessage ?? "请求失败。", result.ErrorCode, context);
    }

    public static IResult Error(int status, string message, string? code, HttpContext context)
    {
        return ApiProblems.Create(context, status, code ?? "request_failed", message);
    }

    public static IResult InvalidCode(HttpContext context)
    {
        return Error(StatusCodes.Status400BadRequest, "验证码无效或已过期。", "invalid_code", context);
    }

    public static IResult SessionExpired(HttpContext context)
    {
        return Error(StatusCodes.Status401Unauthorized, "请重新登录。", IdentityErrors.Unauthorized, context);
    }
}
