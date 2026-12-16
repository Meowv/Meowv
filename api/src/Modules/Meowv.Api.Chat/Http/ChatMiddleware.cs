using Microsoft.AspNetCore.Http.Features;
using Microsoft.Data.Sqlite;

namespace Meowv.Api.Chat.Http;

internal sealed class ChatMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, IOptions<ApiCorsOptions> cors, ILogger<ChatMiddleware> logger)
    {
        context.Response.Headers.CacheControl = "no-store";
        context.Response.Headers.XContentTypeOptions = "nosniff";
        if (context.Request.Path == "/api/v1/chat/health")
        {
            await next(context);
            return;
        }

        var hub = context.Request.Path.StartsWithSegments("/api/v1/chat/hub");
        var write = !HttpMethods.IsGet(context.Request.Method) && !HttpMethods.IsHead(context.Request.Method) && !HttpMethods.IsOptions(context.Request.Method);
        if (hub || write || context.Request.Headers.ContainsKey("Origin"))
        {
            var origin = context.Request.Headers.Origin.ToString();
            if (!cors.Value.AllowedOrigins.Contains(origin, StringComparer.Ordinal) ||
                !string.Equals(origin, $"{context.Request.Scheme}://{context.Request.Host}", StringComparison.OrdinalIgnoreCase) ||
                (write && !hub && context.Request.Headers["X-Chat-Request"] != "1"))
            {
                await ApiProblems.Create(context, 403, "untrusted_origin", "请求来源不受信任。").ExecuteAsync(context);
                return;
            }
        }

        var bodySize = context.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (bodySize is { IsReadOnly: false }) bodySize.MaxRequestBodySize = 8192;
        try
        {
            await next(context);
        }
        catch (ChatException error) when (!context.Response.HasStarted)
        {
            await ApiProblems.Create(context, error.Status, error.Code, error.Message).ExecuteAsync(context);
        }
        catch (SqliteException) when (!context.Response.HasStarted)
        {
            logger.LogWarning("Chat 数据库操作失败。");
            await ApiProblems.Create(context, 503, "chat_unavailable", "聊天室暂不可用，请稍后重试。").ExecuteAsync(context);
        }
        catch (BadHttpRequestException error) when (!context.Response.HasStarted)
        {
            await ApiProblems.Create(context, error.StatusCode, "invalid_request", "请求参数无效。").ExecuteAsync(context);
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
        }
        catch (Exception error) when (!context.Response.HasStarted)
        {
            logger.LogWarning("Chat 请求失败，类型 {ExceptionType}。", error.GetType().Name);
            await ApiProblems.Create(context, 500, "internal", "聊天室服务暂时不可用。").ExecuteAsync(context);
        }
    }
}