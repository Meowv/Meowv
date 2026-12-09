using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Chat.Guests;

internal static class GuestEndpoints
{
    internal static void MapGuestEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/chat/sessions", CreateSession)
            .AllowAnonymous()
            .RequireRateLimiting("chat-session")
            .WithSummary("创建匿名会话；已有会话时复用，昵称变化时改名。");

        endpoints.MapGet("/chat/sessions/current", GetSession)
            .RequireAuthorization(ChatGuestAuthenticationHandler.SchemeName)
            .RequireRateLimiting("chat-http")
            .WithSummary("读取当前匿名会话信息。");

        endpoints.MapDelete("/chat/sessions/current", DeleteSession)
            .AllowAnonymous()
            .RequireRateLimiting("chat-http")
            .WithSummary("退出并销毁当前匿名会话。");
    }

    private static IResult CreateSession(HttpContext http, [FromBody] ChatSessionRequest input, [FromServices] ChatSessionService sessions, [FromServices] ChatOptions options)
    {
        var nickname = ChatValidation.Nickname(input.Nickname, options);
        var current = sessions.ByToken(ChatSessionCookie.Token(http));
        if (current is { Active: true })
        {
            if (string.Equals(current.Response.Guest.Nickname, nickname, StringComparison.Ordinal))
                return Results.Ok(current.Response);
            var renamed = sessions.Rename(current, nickname) ?? throw new ChatException("session_expired", "会话已失效，请重新加入。", 401);
            return Results.Ok(renamed.Response);
        }

        var (session, token) = sessions.Create(nickname);
        ChatSessionCookie.Write(http, token, session.ExpiresAt);
        return Results.Created($"{http.Request.PathBase}{http.Request.Path}", session.Response);
    }

    private static IResult GetSession(HttpContext http, [FromServices] ChatSessionService sessions)
    {
        return Results.Ok(sessions.Require(http.ToCallerContext()).Response);
    }

    private static IResult DeleteSession(HttpContext http, [FromServices] ChatSessionService sessions, [FromServices] ChatPresenceService presence)
    {
        sessions.Logout(ChatSessionCookie.Token(http), presence);
        ChatSessionCookie.Delete(http);
        return Results.NoContent();
    }
}