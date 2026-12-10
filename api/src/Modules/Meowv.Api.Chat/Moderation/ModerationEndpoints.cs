using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Chat.Moderation;

internal static class ModerationEndpoints
{
    internal static void MapModerationEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/chat/admin/session", AdminSession)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("chat-admin-auth")
            .WithSummary("校验平台管理密钥是否有效。");

        endpoints.MapDelete("/chat/admin/messages/{id}", DeleteMessage)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("chat-admin-write")
            .WithSummary("删除指定消息，permanent=true 时永久清除。");

        endpoints.MapPost("/chat/admin/messages/{id}/restore", RestoreMessage)
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("chat-admin-write")
            .WithSummary("恢复已删除的指定消息。");
    }

    private static IResult AdminSession()
    {
        return Results.NoContent();
    }

    private static async Task<IResult> DeleteMessage(HttpContext http, [FromRoute] string id, [FromQuery] bool? permanent,
        [FromServices] ModerationService moderation, CancellationToken cancellationToken)
    {
        var target = MessageEndpoints.Cursor(id)!.Value;
        var deleted = await moderation.DeleteAsync(target, permanent == true, http.ToCallerContext(), cancellationToken);
        return deleted ? Results.NoContent() : Results.NotFound();
    }

    private static async Task<IResult> RestoreMessage(HttpContext http, [FromRoute] string id,
        [FromServices] ModerationService moderation, CancellationToken cancellationToken)
    {
        var target = MessageEndpoints.Cursor(id)!.Value;
        var message = await moderation.RestoreAsync(target, http.ToCallerContext(), cancellationToken);
        return message is null ? Results.NotFound() : Results.Ok(message);
    }
}