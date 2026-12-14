using System.Collections.Concurrent;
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

    private readonly CameraAccessService _access;
    private readonly Timer _cleanupTimer;
    private readonly XiaomiCredentialCache _credentialCache;
    private readonly XiaomiHlsService _hls;
    private readonly ConcurrentDictionary<string, PlaybackTicket> _tickets = new(StringComparer.Ordinal);

    public XiaomiPlaybackTicketService(XiaomiCredentialCache credentialCache, CameraAccessService access, XiaomiHlsService hls)
    {
        _credentialCache = credentialCache;
        _access = access;
        _hls = hls;
        _cleanupTimer = new Timer(_ => PruneExpired(), null, CleanupInterval, CleanupInterval);
    }

    public void Dispose()
    {
        _cleanupTimer.Dispose();
    }

    public string? Create(XiaomiPlaybackTarget target, UserIdentity identity, string grantId)
    {
        if (target.SessionVersion != _credentialCache.GetSessionVersion()) return null;

        Prune();
        while (true)
        {
            var ticket = GenerateTicket();
            var entry = new PlaybackTicket(target, identity.UserId, identity.SessionHash, grantId, DateTimeOffset.UtcNow);
            if (_tickets.TryAdd(Hash(ticket), entry)) return ticket;
        }
    }

    /// <summary>校验票据并返回目标；失败返回 null，调用方不得沿用旧的允许结果。</summary>
    public async Task<XiaomiPlaybackTarget?> ResolveAsync(string ticket, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(ticket)) return null;
        var hash = Hash(ticket);
        if (!_tickets.TryGetValue(hash, out var entry)) return null;

        if (!entry.TryTouch(IdleLifetime) ||
            entry.Target.SessionVersion != _credentialCache.GetSessionVersion() ||
            !await _access.IsTicketAuthorizedAsync(entry.UserId, entry.SessionHash, entry.GrantId, cancellationToken))
        {
            Drop(hash, entry);
            return null;
        }

        return entry.Target;
    }

    /// <summary>该用户是否仍持有指定设备的有效票据；用于云台控制的前置校验。</summary>
    public bool HasActiveFor(Guid userId, string fingerprint)
    {
        var now = DateTimeOffset.UtcNow;
        return _tickets.Values.Any(ticket =>
            ticket.UserId == userId && string.Equals(ticket.Target.DeviceFingerprint, fingerprint, StringComparison.Ordinal) &&
            !ticket.IsExpired(IdleLifetime, now));
    }

    public bool Release(string ticket)
    {
        if (string.IsNullOrWhiteSpace(ticket)) return false;
        var hash = Hash(ticket);
        return _tickets.TryGetValue(hash, out var entry) && Drop(hash, entry);
    }

    /// <summary>该设备是否仍有有效票据；用于判断共享流能否回收。</summary>
    public bool HasAnyFor(string fingerprint)
    {
        var now = DateTimeOffset.UtcNow;
        return _tickets.Values.Any(ticket =>
            string.Equals(ticket.Target.DeviceFingerprint, fingerprint, StringComparison.Ordinal) &&
            !ticket.IsExpired(IdleLifetime, now));
    }

    /// <summary>
    ///     释放一次未完成的观看引用：只有该设备已无其他观看者时才停止共享流，
    ///     不能因为当前请求失败而中断其他用户的播放。
    /// </summary>
    public void ReleaseIfUnused(XiaomiPlaybackTarget target)
    {
        if (!HasAnyFor(target.DeviceFingerprint)) _hls.Stop(target);
    }

    /// <summary>撤销某用户（或某个会话）的全部票据；仅当设备已无其他观看者时才停止共享流。</summary>
    public int RevokeUser(Guid userId, string? sessionHash)
    {
        var removed = 0;
        foreach (var (hash, entry) in _tickets)
        {
            if (entry.UserId != userId) continue;
            if (sessionHash is not null && !string.Equals(entry.SessionHash, sessionHash, StringComparison.Ordinal)) continue;
            if (Drop(hash, entry)) removed++;
        }

        return removed;
    }

    /// <summary>移除单个票据；最后一个观看者离开时回收共享流。</summary>
    private bool Drop(string hash, PlaybackTicket entry)
    {
        if (!_tickets.TryRemove(new KeyValuePair<string, PlaybackTicket>(hash, entry))) return false;
        ReleaseIfUnused(entry.Target);
        return true;
    }

    private void Prune()
    {
        var now = DateTimeOffset.UtcNow;
        var version = _credentialCache.GetSessionVersion();
        foreach (var (hash, entry) in _tickets)
            if (entry.Target.SessionVersion != version || entry.IsExpired(IdleLifetime, now))
                Drop(hash, entry);
    }

    private void PruneExpired()
    {
        try
        {
            Prune();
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

    private sealed class PlaybackTicket(XiaomiPlaybackTarget target, Guid userId, string sessionHash, string grantId, DateTimeOffset createdAt)
    {
        private readonly Lock _gate = new();
        private DateTimeOffset _lastAccess = createdAt;

        public XiaomiPlaybackTarget Target { get; } = target;
        public Guid UserId { get; } = userId;
        public string SessionHash { get; } = sessionHash;
        public string GrantId { get; } = grantId;
        private DateTimeOffset AbsoluteExpiresAt { get; } = createdAt.Add(AbsoluteLifetime);

        public bool TryTouch(TimeSpan idleLifetime)
        {
            lock (_gate)
            {
                var now = DateTimeOffset.UtcNow;
                if (now >= AbsoluteExpiresAt || now - _lastAccess > idleLifetime) return false;

                _lastAccess = now;
                return true;
            }
        }

        public bool IsExpired(TimeSpan idleLifetime, DateTimeOffset now)
        {
            lock (_gate)
            {
                return now >= AbsoluteExpiresAt || now - _lastAccess > idleLifetime;
            }
        }
    }
}