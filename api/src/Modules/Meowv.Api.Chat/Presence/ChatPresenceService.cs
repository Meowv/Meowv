using Microsoft.AspNetCore.SignalR;

namespace Meowv.Api.Chat.Presence;

internal sealed class ChatPresenceService(
    ChatOptions options,
    IUserSessionValidator validator,
    IUserDirectory directory,
    IUserDisplayNameSource names,
    IHubContext<ChatHub> hub,
    ILogger<ChatPresenceService> logger)
    : IUserSessionObserver, IUserProfileObserver
{
    private readonly Dictionary<string, Connection> _connections = new();
    private readonly Lock _gate = new();

    public int OnlineUsers => Participants.Length;

    internal string[] ConnectionIds
    {
        get
        {
            lock (_gate)
            {
                return [.. _connections.Keys];
            }
        }
    }

    internal ChatParticipant[] Participants
    {
        get
        {
            lock (_gate)
            {
                return [.. _connections.Values.Where(c => c.Ready).Select(c => c.User).DistinctBy(user => user.Id)];
            }
        }
    }

    public async Task ProfileChangedAsync(Guid userId)
    {
        lock (_gate)
        {
            if (_connections.Values.All(c => c.Identity.UserId != userId)) return;
        }

        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(3));
            var user = await ProfileAsync(userId, timeout.Token);
            var changed = false;
            lock (_gate)
            {
                foreach (var connection in _connections.Values.Where(connection => connection.Identity.UserId == userId && connection.User != user))
                {
                    connection.User = user;
                    changed = true;
                }
            }

            if (changed) await hub.Clients.All.SendAsync("presence.changed", new ChatPresence(OnlineUsers), timeout.Token);
        }
        catch (Exception error)
        {
            logger.LogWarning("更新聊天室公开资料失败，类型 {ErrorType}。", error.GetType().Name);
        }
    }

    public Task SessionEndedAsync(UserSessionEnded notice, CancellationToken cancellationToken)
    {
        string[] ids;
        lock (_gate)
        {
            ids =
            [
                .. _connections.Where(pair => pair.Value.Identity.UserId == notice.UserId &&
                                              (notice.SessionHash is null || pair.Value.Identity.SessionHash == notice.SessionHash)).Select(pair => pair.Key)
            ];
        }

        foreach (var id in ids) AbortConnection(id);
        return Task.CompletedTask;
    }

    private async Task<ChatParticipant> ProfileAsync(Guid id, CancellationToken token)
    {
        var profile = await directory.FindAsync(id, token) ?? throw Expired();
        var name = await names.GetDisplayNameAsync(id, token);
        if (string.IsNullOrWhiteSpace(name) || name.Any(c => char.IsControl(c) || ChatValidation.IsSpoofingFormat(c)))
            name = profile.DisplayName;
        return new ChatParticipant(id.ToString(), name.Normalize(), profile.HasCustomAvatar ? profile.AvatarRevision : 0);
    }

    internal async Task AddAsync(string id, UserIdentity identity, Action abort, CancellationToken token)
    {
        var user = await ProfileAsync(identity.UserId, token);
        var connection = new Connection(identity, user, abort);
        lock (_gate)
        {
            if (_connections.Count >= options.MaxConnections ||
                _connections.Values.Count(c => c.Identity.UserId == identity.UserId) >= options.MaxConnectionsPerUser)
                throw new ChatException("connection_limit", "连接数已达上限，请关闭多余标签页后重试。", 429);
            _connections.Add(id, connection);
        }

        // 先登记再复查，覆盖握手时恰好注销的情况。复查前不参与广播。
        if (!await ValidateAsync(id, connection, token)) throw Expired();
        lock (_gate)
        {
            if (!_connections.TryGetValue(id, out var current)) throw Expired();
            current.Ready = true;
        }
    }

    internal async Task<ChatParticipant> RequireAsync(string id, CancellationToken token)
    {
        if (!await IsActiveAsync(id, token)) throw Expired();
        lock (_gate)
        {
            return _connections.GetValueOrDefault(id)?.User ?? throw Expired();
        }
    }

    internal async Task<bool> IsActiveAsync(string id, CancellationToken token)
    {
        Connection? connection;
        lock (_gate)
        {
            if (!_connections.TryGetValue(id, out connection) || !connection.Ready) return false;
        }

        return await ValidateAsync(id, connection, token);
    }

    private async Task<bool> ValidateAsync(string id, Connection connection, CancellationToken token)
    {
        try
        {
            var identity = connection.Identity;
            if (await validator.IsActiveAsync(identity.UserId, identity.SessionHash, token))
                lock (_gate)
                {
                    return _connections.ContainsKey(id);
                }
        }
        catch (Exception)
        {
            // 身份服务不可用时也要停止向此连接发送内容。
        }

        AbortConnection(id);
        return false;
    }

    public void Remove(string id)
    {
        lock (_gate)
        {
            _connections.Remove(id);
        }
    }

    internal void AbortConnection(string id)
    {
        Connection? connection;
        lock (_gate)
        {
            _connections.Remove(id, out connection);
        }

        connection?.Abort();
    }

    internal async Task ExpireAsync(CancellationToken token)
    {
        foreach (var id in ConnectionIds) await IsActiveAsync(id, token);
    }

    private static ChatException Expired()
    {
        return new ChatException("session_expired", "会话已失效，请重新登录。", 401);
    }

    private sealed class Connection(UserIdentity identity, ChatParticipant user, Action abort)
    {
        public UserIdentity Identity { get; } = identity;
        public ChatParticipant User { get; set; } = user;
        public Action Abort { get; } = abort;
        public bool Ready { get; set; }
    }
}