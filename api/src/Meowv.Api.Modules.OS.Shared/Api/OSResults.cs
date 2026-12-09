
namespace Meowv.Api.Modules.OS.Shared.Api;

public static class OSResults
{
    public static IResult From<T>(OSAccountResult<T> result, HttpContext context, Func<T, IResult>? onSuccess = null)
    {
        if (result.Ok)
            return onSuccess is not null ? onSuccess(result.Value!) : Results.NoContent();

        var status = result.ErrorCode switch
        {
            OSErrorCodes.Validation => StatusCodes.Status400BadRequest,
            OSErrorCodes.Conflict => StatusCodes.Status409Conflict,
            OSErrorCodes.Unauthorized => StatusCodes.Status401Unauthorized,
            OSErrorCodes.Forbidden => StatusCodes.Status403Forbidden,
            OSErrorCodes.NotFound => StatusCodes.Status404NotFound,
            OSErrorCodes.Throttled => StatusCodes.Status429TooManyRequests,
            "email_delivery_failed" => StatusCodes.Status503ServiceUnavailable,
            OSErrorCodes.PayloadTooLarge => StatusCodes.Status413PayloadTooLarge,
            _ => StatusCodes.Status400BadRequest
        };

        return Error(status, result.ErrorMessage ?? "请求失败。", result.ErrorCode, context);
    }

    public static IResult Error(int status, string message, string? code, HttpContext context, List<OSApiErrorDetail>? details = null)
    {
        var requestId = context.Items[OSRequestIdMiddleware.ItemKey] as string;
        return Results.Json(new OSApiError(message, code, requestId, details), OSJson.Options, statusCode: status);
    }
}