using System.Security.Cryptography;
using System.Text;

namespace Meowv.Api.Camera.Playback;

/// <summary>
///     HLS 播放票据：绑定用户会话、授权版本、目标流与上游会话版本。
///     票据本身是不透明随机值，服务端只保存其哈希；任何一次访问都会复查有效性。
/// </summary>
internal sealed class XiaomiPlaybackTicketService : IDisposable
{
    internal static readonly TimeSpan IdleLifetime = TimeSpan.FromMinutes(10);
    internal static readonly TimeSpan AbsoluteLifetime = TimeSpan.FromMinutes(60);
    private static readonly TimeSpan CleanupInterval = TimeSpan.FromMinutes(1);
    private readonly Func<Guid, string, string, CancellationToken, Task<bool>> _authorize;
    private readonly Timer _cleanupTimer;

    private readonly Lock _gate = new();
    private readonly IXiaomiPlaybackStreams _streams;
    private readonly Dictionary<string, PlaybackTicket> _tickets = new(StringComparer.Ordinal);

    public XiaomiPlaybackTicketService(CameraAccessService access, XiaomiHlsService hls)
        : this(hls, access.IsTicketAuthorizedAsync)
    {
    }

    internal XiaomiPlaybackTicketService(IXiaomiPlaybackStreams streams, Func<Guid, string, string, CancellationToken, Task<bool>> authorize)
    {
        _streams = streams;
        _authorize = authorize;
        _cleanupTimer = new Timer(_ => PruneExpired(), null, CleanupInterval, CleanupInterval);
    }

    public void Dispose()
    {
        _cleanupTimer.Dispose();
    }

    // 获取共享流和登记准备引用不可分割。授权复查在锁外进行，此时引用已能阻止最后一个旧观众误停流。
    public Reservation? Prepare(string fingerprint, long sessionVersion, UserIdentity identity, string grantId)
    {
        lock (_gate)
        {
            Prune();
            var ticket = GenerateTicket();
            var hash = Hash(ticket);
            while (_tickets.ContainsKey(hash))
            {
                ticket = GenerateTicket();
                hash = Hash(ticket);
            }

            if (_streams.Start(fingerprint, sessionVersion) is not { } target) return null;
            _tickets.Add(hash, new PlaybackTicket(target, identity, grantId, DateTimeOffset.UtcNow));
            return new Reservation(this, target, ticket, hash);
        }
    }

    /// <summary>复查会话和授权期间可能发生注销、主动释放或换流，返回前必须再次核对引用。</summary>
    public async Task<XiaomiPlaybackTarget?> ResolveAsync(string ticket, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(ticket)) return null;
        var hash = Hash(ticket);
        PlaybackTicket? entry;
        lock (_gate)
        {
            if (!_tickets.TryGetValue(hash, out entry) || !entry.Active) return null;
            if (entry.IsExpired(DateTimeOffset.UtcNow) || !_streams.IsCurrent(entry.Target))
            {
                Drop(hash, entry);
                return null;
            }
        }

        var authorized = await _authorize(entry.Identity.UserId, entry.Identity.SessionHash, entry.GrantId, cancellationToken);
        lock (_gate)
        {
            if (!_tickets.TryGetValue(hash, out var current) || !ReferenceEquals(current, entry)) return null;
            if (!authorized || entry.IsExpired(DateTimeOffset.UtcNow) || !_streams.IsCurrent(entry.Target))
            {
                Drop(hash, entry);
                return null;
            }

            entry.LastAccess = DateTimeOffset.UtcNow;
            return entry.Target;
        }
    }

    /// <summary>只将指令交给当前浏览器会话、当前授权版本正在观看的那一代流。</summary>
    public Task<XiaomiMotorStepResult> MotorStepAsync(UserIdentity identity, string grantId, string fingerprint, int operation, CancellationToken cancellationToken)
    {
        lock (_gate)
        {
            var now = DateTimeOffset.UtcNow;
            foreach (var entry in _tickets.Values)
            {
                if (!entry.Active || entry.Identity != identity || entry.GrantId != grantId ||
                    entry.Target.DeviceFingerprint != fingerprint || entry.IsExpired(now) ||
                    !_streams.CanAcceptRequests(entry.Target)) continue;

                // 交付时仍持有引用锁；实际发送的异步等待不持锁。
                return _streams.MotorStepAsync(entry.Target, operation, cancellationToken);
            }

            return Task.FromResult(XiaomiMotorStepResult.NoSession);
        }
    }

    public bool Release(string ticket)
    {
        if (string.IsNullOrWhiteSpace(ticket)) return false;
        var hash = Hash(ticket);
        lock (_gate)
        {
            if (!_tickets.TryGetValue(hash, out var entry) || !entry.Active) return false;
            Drop(hash, entry);
            return true;
        }
    }

    /// <summary>注销或授权撤销也要作废正在等待复查的准备引用。</summary>
    public int RevokeUser(Guid userId, string? sessionHash)
    {
        lock (_gate)
        {
            var removed = 0;
            foreach (var (hash, entry) in _tickets)
            {
                if (entry.Identity.UserId != userId || (sessionHash is not null && entry.Identity.SessionHash != sessionHash)) continue;
                Drop(hash, entry);
                removed++;
            }

            return removed;
        }
    }

    // 调用者持有 _gate；判零到按实例停流之间不能插入新的 Prepare。
    private void Drop(string hash, PlaybackTicket entry)
    {
        _tickets.Remove(hash);
        if (_tickets.Values.All(other => other.Target != entry.Target)) _streams.Stop(entry.Target);
    }

    private void Prune()
    {
        var now = DateTimeOffset.UtcNow;
        foreach (var (hash, entry) in _tickets)
            if (!_streams.IsCurrent(entry.Target) || entry.IsExpired(now))
                Drop(hash, entry);
    }

    private void PruneExpired()
    {
        try
        {
            lock (_gate)
            {
                Prune();
            }
        }
        catch
        {
            // 定时回收失败不影响正在使用的票据；下一个周期或下一次创建会再次清理。
        }
    }

    private static string GenerateTicket()
    {
        var bytes = RandomNumberGenerator.GetBytes(32);
        try
        {
            return $"pt_{Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')}";
        }
        finally
        {
            CryptographicOperations.ZeroMemory(bytes);
        }
    }

    private static string Hash(string ticket)
    {
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(ticket)));
    }

    /// <summary>签发成功前的退出、异常和取消均归还准备引用，已撤销的引用不能再次激活。</summary>
    internal sealed class Reservation(XiaomiPlaybackTicketService owner, XiaomiPlaybackTarget target, string ticket, string hash) : IDisposable
    {
        public XiaomiPlaybackTarget Target { get; } = target;

        public void Dispose()
        {
            lock (owner._gate)
            {
                if (owner._tickets.TryGetValue(hash, out var entry) && !entry.Active) owner.Drop(hash, entry);
            }
        }

        public string? Activate(CancellationToken cancellationToken)
        {
            lock (owner._gate)
            {
                cancellationToken.ThrowIfCancellationRequested();
                if (!owner._tickets.TryGetValue(hash, out var entry) || entry.Active ||
                    entry.IsExpired(DateTimeOffset.UtcNow) || !owner._streams.CanAcceptRequests(Target)) return null;
                entry.Active = true;
                entry.LastAccess = DateTimeOffset.UtcNow;
                return ticket;
            }
        }
    }

    private sealed class PlaybackTicket(XiaomiPlaybackTarget target, UserIdentity identity, string grantId, DateTimeOffset createdAt)
    {
        public XiaomiPlaybackTarget Target { get; } = target;
        public UserIdentity Identity { get; } = identity;
        public string GrantId { get; } = grantId;
        public bool Active { get; set; }
        public DateTimeOffset LastAccess { get; set; } = createdAt;

        private DateTimeOffset AbsoluteExpiresAt { get; } = createdAt.Add(AbsoluteLifetime);

        public bool IsExpired(DateTimeOffset now)
        {
            return now >= AbsoluteExpiresAt || now - LastAccess > IdleLifetime;
        }
    }
}