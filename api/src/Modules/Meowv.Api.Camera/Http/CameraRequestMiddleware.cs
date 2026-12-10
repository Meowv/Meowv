using Microsoft.AspNetCore.Routing;
using Microsoft.Data.Sqlite;

namespace Meowv.Api.Camera.Http;

/// <summary>摄像头模块的缓存头与异常边界；写请求来源校验由 <see cref="TrustedOriginMiddleware"/> 负责。</summary>
internal sealed partial class CameraRequestMiddleware(RequestDelegate next, ILogger<CameraRequestMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        context.Response.Headers.CacheControl = "no-store";
        context.Response.Headers.XContentTypeOptions = "nosniff";
        try
        {
            await next(context);
        }
        catch (Exception ex) when (!context.Response.HasStarted)
        {
            var (status, message, code) = ex switch
            {
                BadHttpRequestException bad => (bad.StatusCode, "请求参数无效。", "invalid_request"),
                InvalidDataException => (StatusCodes.Status400BadRequest, "请求体无效。", "invalid_request"),
                OperationCanceledException when context.RequestAborted.IsCancellationRequested => (499, "请求已取消。", "cancelled"),
                SqliteException or ApiDatabaseSchemaException =>
                    (StatusCodes.Status503ServiceUnavailable, "摄像头服务暂不可用。", "camera_unavailable"),
                _ => (StatusCodes.Status500InternalServerError, "服务暂时不可用。", "internal_error")
            };

            // 播放清单与分片路径含票据，日志只记录路由模板。
            if (status >= 500) LogUnhandled(ex, context.Request.Method, RouteTemplate(context));
            if (context.RequestAborted.IsCancellationRequested) return;

            context.Response.Clear();
            context.Response.StatusCode = status;
            await ApiProblems.Create(context, status, code, message).ExecuteAsync(context);
        }
    }

    private static string RouteTemplate(HttpContext context)
    {
        return (context.GetEndpoint() as RouteEndpoint)?.RoutePattern.RawText ?? "unmatched";
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Unhandled camera exception for {Method} {Route}")]
    private partial void LogUnhandled(Exception exception, string method, string route);
}
