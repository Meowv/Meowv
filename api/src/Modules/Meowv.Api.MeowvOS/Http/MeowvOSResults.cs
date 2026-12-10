namespace Meowv.Api.MeowvOS.Http;

internal static class MeowvOSResults
{
    public static IResult From<T>(OperationResult<T> result, HttpContext context, Func<T, IResult>? onSuccess = null)
    {
        if (result.Ok)
            return onSuccess is not null ? onSuccess(result.Value!) : Results.NoContent();

        var status = result.ErrorCode switch
        {
            ErrorCodes.Validation => StatusCodes.Status400BadRequest,
            ErrorCodes.Conflict => StatusCodes.Status409Conflict,
            ErrorCodes.Unauthorized => StatusCodes.Status401Unauthorized,
            ErrorCodes.Forbidden => StatusCodes.Status403Forbidden,
            ErrorCodes.NotFound => StatusCodes.Status404NotFound,
            ErrorCodes.Throttled => StatusCodes.Status429TooManyRequests,
            "email_delivery_failed" => StatusCodes.Status503ServiceUnavailable,
            ErrorCodes.PayloadTooLarge => StatusCodes.Status413PayloadTooLarge,
            _ => StatusCodes.Status400BadRequest
        };

        return Error(status, result.ErrorMessage ?? "请求失败。", result.ErrorCode, context);
    }

    public static IResult Error(int status, string message, string? code, HttpContext context, ApiProblemDetail[]? details = null)
    {
        return ApiProblems.Create(context, status, code ?? "request_failed", message, details);
    }
}