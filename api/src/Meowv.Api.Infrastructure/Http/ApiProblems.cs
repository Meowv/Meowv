using System.Text.Json;

namespace Meowv.Api.Infrastructure.Http;

public static class ApiProblems
{
    public static IResult Create(HttpContext context, int status, string code, string title,
        ApiProblemDetail[]? errors = null, JsonElement? current = null)
    {
        context.Response.Headers.CacheControl = "no-store";
        var problem = new ApiProblemDetails($"urn:meowv:error:{code.Replace('_', '-')}", title, status, code,
            context.TraceIdentifier, errors, current);
        return Results.Json(problem, ApiJsonContext.Default.ApiProblemDetails,
            contentType: "application/problem+json", statusCode: status);
    }

    public static Task WriteStatusAsync(HttpContext context)
    {
        var (code, title) = context.Response.StatusCode switch
        {
            400 => ("validation_error", "请求参数无效。"),
            401 => ("unauthorized", "请先完成认证。"),
            403 => ("forbidden", "没有权限执行该操作。"),
            404 => ("not_found", "资源不存在。"),
            409 => ("conflict", "请求与当前状态冲突。"),
            410 => ("playback_ticket_invalid", "播放票据已失效。"),
            413 => ("payload_too_large", "请求体超过大小上限。"),
            415 => ("unsupported_media_type", "请求内容类型无效。"),
            429 => ("rate_limited", "请求过于频繁，请稍后重试。"),
            502 => ("upstream_unavailable", "上游服务暂不可用。"),
            503 => ("module_unavailable", "模块暂不可用。"),
            _ => ("request_failed", "请求失败。")
        };
        return Create(context, context.Response.StatusCode, code, title).ExecuteAsync(context);
    }
}
