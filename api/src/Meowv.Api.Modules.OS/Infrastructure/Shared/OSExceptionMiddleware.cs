
namespace Meowv.Api.Modules.OS.Infrastructure.Shared;

public sealed partial class OSExceptionMiddleware(RequestDelegate next, ILogger<OSExceptionMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        if (!context.Request.Path.StartsWithSegments("/api/os"))
        {
            await next(context);
            return;
        }

        try
        {
            var request = context.Request;
            if (request.Path.StartsWithSegments("/api/os/auth") || request.Path.StartsWithSegments("/api/os/user") ||
                request.Path.StartsWithSegments("/api/os/layout") || request.Path.StartsWithSegments("/api/os/setup"))
                context.Response.Headers.CacheControl = "no-store";
            if (!HttpMethods.IsGet(request.Method) && !HttpMethods.IsHead(request.Method) && !HttpMethods.IsOptions(request.Method))
            {
                var expected = $"{request.Scheme}://{request.Host}";
                if (request.Headers.Origin.Count != 1 ||
                    !string.Equals(request.Headers.Origin[0], expected, StringComparison.OrdinalIgnoreCase))
                    throw new OSApiException(403, "请求来源无效。", OSErrorCodes.Forbidden);
            }

            await next(context);
        }
        catch (Exception ex) when (!context.Response.HasStarted)
        {
            var requestId = context.Items[OSRequestIdMiddleware.ItemKey] as string;
            var (status, error, code) = ex switch
            {
                OSApiException api => (api.StatusCode, api.Message, api.Code),
                BadHttpRequestException bad => (bad.StatusCode, "请求体无效。", "invalid_request"),
                OperationCanceledException when context.RequestAborted.IsCancellationRequested =>
                    (499, "请求已取消。", "cancelled"),
                _ => (StatusCodes.Status500InternalServerError, "服务暂时不可用。", "internal_error")
            };

            if (status >= 500)
                LogUnhandled(ex, context.Request.Method, context.Request.Path.Value ?? string.Empty);
            else
                LogHandled(status, context.Request.Method, context.Request.Path.Value ?? string.Empty, error);

            if (context.RequestAborted.IsCancellationRequested) return;

            context.Response.Clear();
            context.Response.StatusCode = status;
            context.Response.Headers.CacheControl = "no-store";
            var details = ex is OSApiException { Details: { } d } ? d : null;
            await context.Response.WriteAsJsonAsync(
                new OSApiError(error, code, requestId, details),
                OSJson.Options,
                context.RequestAborted);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Unhandled MeowvOS exception for {Method} {Path}")]
    private partial void LogUnhandled(Exception exception, string method, string path);

    [LoggerMessage(Level = LogLevel.Information, Message = "Handled MeowvOS {Status} for {Method} {Path}: {Message}")]
    private partial void LogHandled(int status, string method, string path, string message);
}