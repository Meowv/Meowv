using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Chat.Presence;

internal static class PresenceEndpoints
{
    internal static void MapPresenceEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/chat/participants", Participants)
            .RequireAuthorization(ChatGuestAuthenticationHandler.SchemeName)
            .RequireRateLimiting("chat-http")
            .WithSummary("在线与最近出现的参与者列表。");

        endpoints.MapGet("/chat/status", Status)
            .RequireAuthorization(ChatGuestAuthenticationHandler.SchemeName)
            .RequireRateLimiting("chat-http")
            .WithSummary("在线人数与聊天室限制参数。");
    }

    private static IResult Participants([FromServices] GuestStore guests, [FromServices] ChatPresenceService presence)
    {
        var online = presence.OnlineGuests;
        return Results.Ok(online.Select(chatGuest => new ChatParticipant(chatGuest.Id, chatGuest.Nickname, chatGuest.AvatarSeed, true)).Concat(guests.RecentGuests().Where(chatGuest => online.All(active => active.Id != chatGuest.Id)).Select(chatGuest => new ChatParticipant(chatGuest.Id, chatGuest.Nickname, chatGuest.AvatarSeed, false))).Take(200).ToArray());
    }

    private static IResult Status([FromServices] ChatPresenceService presence, [FromServices] ChatOptions options)
    {
        return Results.Ok(new ChatStatus(presence.OnlineUsers, DateTimeOffset.UtcNow, options.MessageCleanupEnabled, options.RetentionDays, options.MaxMessageChars, options.MaxMessageBytes));
    }
}