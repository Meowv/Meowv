using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Data.Sqlite;

namespace Meowv.Api.Modules.Chat.Api.Hubs;

[Authorize(Policy = ChatGuestAuthenticationHandler.SchemeName)]
public sealed class ChatHub(ChatSessionService sessions, ChatPresenceService presence, ChatService service) : Hub
{
    public override async Task OnConnectedAsync()
    {
        try
        {
            var caller = Context.GetHttpContext()?.ToCallerContext() ?? CallerContext.Empty();
            var session = sessions.Require(caller);
            presence.Add(Context.ConnectionId, session, Context.Abort);
        }
        catch (ChatException error)
        {
            Context.Abort();
            throw new HubException(error.Code + ": " + error.Message);
        }

        await Clients.All.SendAsync("presence.changed", new ChatPresence(presence.OnlineUsers));
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        presence.Remove(Context.ConnectionId);
        await Clients.All.SendAsync("presence.changed", new ChatPresence(presence.OnlineUsers));
        await base.OnDisconnectedAsync(exception);
    }

    public async Task<ChatAck> SendMessage(string clientMessageId, string content, string? replyToId, ChatMentionRequest[]? mentions)
    {
        try
        {
            var caller = Context.GetHttpContext()?.ToCallerContext() ?? CallerContext.Empty();
            return await service.SendAsync(caller, clientMessageId, content, replyToId, mentions, Context.ConnectionAborted);
        }
        catch (ChatException error)
        {
            throw new HubException(error.Code + ": " + error.Message);
        }
        catch (SqliteException)
        {
            throw new HubException("chat_unavailable: 消息暂时无法保存，请稍后重试。");
        }
    }
}