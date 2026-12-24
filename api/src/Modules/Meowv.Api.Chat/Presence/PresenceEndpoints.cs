using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Chat.Presence;

internal static class PresenceEndpoints
{
    internal static void MapPresenceEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/chat/participants", Participants)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("chat-http")
            .WithSummary("在线参与者列表。");

        endpoints.MapGet("/chat/participants/{id:guid}/avatar", Avatar)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("chat-http")
            .WithSummary("读取在线成员或消息作者的头像。");

        endpoints.MapGet("/chat/status", Status)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("chat-http")
            .WithSummary("在线人数与聊天室限制参数。");
    }

    private static async Task<IResult> Avatar(Guid id, HttpContext http, [FromServices] ChatPresenceService presence,
        [FromServices] MessageStore messages, [FromServices] IUserDirectory users, CancellationToken token)
    {
        var key = id.ToString();
        if (presence.Participants.All(p => p.Id != key) && !messages.HasAuthor(key)) return Results.NotFound();
        http.Response.Headers.CacheControl = "private, no-store";
        http.Response.Headers["X-Content-Type-Options"] = "nosniff";
        var avatar = await users.ReadAvatarAsync(id, token);
        return avatar is { } image ? Results.File(image.Content, image.Type) : Results.NotFound();
    }

    private static IResult Participants([FromServices] ChatPresenceService presence)
    {
        return Results.Ok(presence.Participants);
    }

    private static IResult Status([FromServices] ChatPresenceService presence, [FromServices] ChatOptions options)
    {
        return Results.Ok(new ChatStatus(presence.OnlineUsers, DateTimeOffset.UtcNow, options.MessageCleanupEnabled, options.RetentionDays, options.MaxMessageChars, options.MaxMessageBytes));
    }
}