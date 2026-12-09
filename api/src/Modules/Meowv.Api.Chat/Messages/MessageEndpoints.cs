using System.Globalization;
using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Chat.Messages;

internal static class MessageEndpoints
{
    internal static void MapMessageEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/chat/messages", Messages)
            .RequireAuthorization(ChatGuestAuthenticationHandler.SchemeName)
            .RequireRateLimiting("chat-http")
            .WithSummary("按游标分页读取历史消息。");

        endpoints.MapGet("/chat/messages/{id}/context", Context)
            .RequireAuthorization(ChatGuestAuthenticationHandler.SchemeName)
            .RequireRateLimiting("chat-http")
            .WithSummary("读取指定消息前后的上下文。");
    }

    private static IResult Messages([FromQuery] string? beforeId, [FromQuery] string? afterId, [FromQuery] int? limit, [FromServices] MessageStore repository, [FromServices] ChatOptions options)
    {
        if (beforeId is not null && afterId is not null) throw new ChatException("invalid_cursor", "不能同时指定 beforeId 和 afterId。");
        if (limit < 1 || limit > options.MaxHistoryPageSize) throw new ChatException("invalid_limit", $"每页数量须为 1–{options.MaxHistoryPageSize}。");
        return Results.Ok(repository.History(Cursor(beforeId), Cursor(afterId), limit ?? options.HistoryPageSize));
    }

    private static IResult Context([FromRoute] string id, [FromServices] MessageStore repository)
    {
        var context = repository.Context(Cursor(id)!.Value);
        return context is null ? Results.NotFound() : Results.Ok(context);
    }

    internal static long? Cursor(string? value)
    {
        if (value is null) return null;
        if (!long.TryParse(value, NumberStyles.None, CultureInfo.InvariantCulture, out var cursor) || cursor < 1)
            throw new ChatException("invalid_cursor", "消息游标无效。");
        return cursor;
    }
}