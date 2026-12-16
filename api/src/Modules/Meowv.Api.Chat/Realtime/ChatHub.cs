using Microsoft.AspNetCore.SignalR;
using Microsoft.Data.Sqlite;

namespace Meowv.Api.Chat.Realtime;

internal sealed class ChatHub(ChatPresenceService presence, ChatService service) : Hub
{
    public override async Task OnConnectedAsync()
    {
        try
        {
            var http = Context.GetHttpContext();
            var identity = Context.User is null ? null : UserClaims.Identity(Context.User);
            // 浏览器 WebSocket 不能自定义切换头，账号 ID 仅用于与已认证 Cookie 做一致性检查。
            if (identity is null || http?.Request.Query["userId"].ToString() != identity.UserId.ToString())
                throw new ChatException("session_changed", "账号已切换，请重新连接。", 401);
            await presence.AddAsync(Context.ConnectionId, identity, Context.Abort, Context.ConnectionAborted);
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
            var ip = Context.GetHttpContext()?.Connection.RemoteIpAddress?.ToString() ?? "unknown";
            return await service.SendAsync(Context.ConnectionId, ip, clientMessageId, content, replyToId, mentions, Context.ConnectionAborted);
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