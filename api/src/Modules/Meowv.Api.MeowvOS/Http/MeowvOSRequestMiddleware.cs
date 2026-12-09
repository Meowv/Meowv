namespace Meowv.Api.MeowvOS.Http;

internal sealed partial class MeowvOSRequestMiddleware(RequestDelegate next, ILogger<MeowvOSRequestMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            var request = context.Request;
            if (request.Path.StartsWithSegments("/api/v1/os/identity") || request.Path.StartsWithSegments("/api/v1/os/workspace") ||
                request.Path.StartsWithSegments("/api/v1/os/setup"))
                context.Response.Headers.CacheControl = "no-store";
            if (!HttpMethods.IsGet(request.Method) && !HttpMethods.IsHead(request.Method) && !HttpMethods.IsOptions(request.Method))
            {
                var expected = $"{request.Scheme}://{request.Host}";
                if (request.Headers.Origin.Count != 1 ||
                    !string.Equals(request.Headers.Origin[0], expected, StringComparison.OrdinalIgnoreCase))
                    throw new MeowvOSException(403, "请求来源无效。", ErrorCodes.Forbidden);
            }

            await next(context);
        }
        catch (Exception ex) when (!context.Response.HasStarted)
        {
            var (status, error, code) = ex switch
            {
                MeowvOSException api => (api.StatusCode, api.Message, api.Code),
                BadHttpRequestException bad => (bad.StatusCode, "请求参数无效。", ErrorCodes.Validation),
                InvalidDataException => (StatusCodes.Status400BadRequest, "请求体无效。", ErrorCodes.Validation),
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
            var details = ex is MeowvOSException { Details: { } d } ? d : null;
            await MeowvOSResults.Error(status, error, code, context, details).ExecuteAsync(context);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Unhandled MeowvOS exception for {Method} {Path}")]
    private partial void LogUnhandled(Exception exception, string method, string path);

    [LoggerMessage(Level = LogLevel.Information, Message = "Handled MeowvOS {Status} for {Method} {Path}: {Message}")]
    private partial void LogHandled(int status, string method, string path, string message);
}