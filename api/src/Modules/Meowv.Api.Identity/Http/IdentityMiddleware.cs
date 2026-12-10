using Microsoft.Data.Sqlite;

namespace Meowv.Api.Identity.Http;

/// <summary>身份模块的异常边界与缓存头；写请求的来源校验由 <see cref="TrustedOriginMiddleware"/> 负责。</summary>
internal sealed partial class IdentityMiddleware(RequestDelegate next, ILogger<IdentityMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        context.Response.Headers.CacheControl = "no-store";
        try
        {
            await next(context);
        }
        catch (Exception ex) when (!context.Response.HasStarted)
        {
            var (status, message, code) = ex switch
            {
                IdentityException api => (api.StatusCode, api.Message, api.Code),
                BadHttpRequestException bad => (bad.StatusCode, "请求参数无效。", IdentityErrors.Validation),
                InvalidDataException => (StatusCodes.Status400BadRequest, "请求体无效。", IdentityErrors.Validation),
                OperationCanceledException when context.RequestAborted.IsCancellationRequested =>
                    (499, "请求已取消。", "cancelled"),
                SqliteException or ApiDatabaseSchemaException =>
                    (StatusCodes.Status503ServiceUnavailable, "身份服务暂不可用。", IdentityErrors.Unavailable),
                _ => (StatusCodes.Status500InternalServerError, "服务暂时不可用。", "internal_error")
            };

            if (status >= 500)
                LogUnhandled(ex, context.Request.Method, context.Request.Path.Value ?? string.Empty);
            else
                LogHandled(status, context.Request.Method, context.Request.Path.Value ?? string.Empty, message);

            if (context.RequestAborted.IsCancellationRequested) return;

            context.Response.Clear();
            context.Response.StatusCode = status;
            await IdentityResults.Error(status, message, code, context).ExecuteAsync(context);
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Unhandled identity exception for {Method} {Path}")]
    private partial void LogUnhandled(Exception exception, string method, string path);

    [LoggerMessage(Level = LogLevel.Information, Message = "Handled identity {Status} for {Method} {Path}: {Message}")]
    private partial void LogHandled(int status, string method, string path, string message);
}
