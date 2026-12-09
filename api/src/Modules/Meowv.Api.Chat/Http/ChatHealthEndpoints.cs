using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Chat.Http;

internal static class ChatHealthEndpoints
{
    internal static void MapChatHealthEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/chat/health", Health)
            .AllowAnonymous()
            .WithMetadata(ModuleEndpointAvailability.Health)
            .WithSummary("聊天室模块就绪状态。");
    }

    private static IResult Health([FromServices] ChatRuntime runtime)
    {
        return Results.Json(new ChatHealth(runtime.State.ToStatus()), ChatJsonContext.Default.ChatHealth, statusCode: runtime.Ready ? 200 : 503);
    }
}