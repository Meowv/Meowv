namespace Meowv.Api.Music.Http;

/// <summary>音乐端点共用的可选身份读取与限流分区。</summary>
internal static class MusicUser
{
    internal static ValueTask<UserSession> ResolveAsync(HttpContext context)
    {
        var accessor = context.RequestServices.GetRequiredService<IUserSessionAccessor>();
        return new ValueTask<UserSession>(accessor.ResolveAsync(context, context.RequestAborted));
    }

    internal static string? Id(UserSession session)
    {
        return session.UserId?.ToString("D");
    }

    /// <summary>限流与并发分区使用明确前缀，保留 IP 兜底。</summary>
    internal static string Partition(HttpContext context, UserSession session)
    {
        return session.UserId is { } id
            ? "user:" + id.ToString("D")
            : "ip:" + (context.Connection.RemoteIpAddress?.ToString() ?? "unknown");
    }
}
