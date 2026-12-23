using System.Net;
using System.Security.Cryptography;
using System.Text;
using Meowv.Api.Camera.Streaming.Shared;

namespace Meowv.Api.Camera.Streaming.WebRtc;

/// <summary>本机 MediaMTX WHEP 的授权代理；网关 session URL 永不发送到浏览器。</summary>
internal sealed class XiaomiWebRtcService : IAsyncDisposable
{
    private readonly Lock _gate = new();
    private readonly XiaomiCredentialCache? _cache;
    private readonly Func<long> _version;
    private readonly Func<Guid, string, string, CancellationToken, Task<bool>> _authorize;
    private readonly XiaomiSharedStreams _streams;
    private readonly string _ffmpeg;
    private readonly XiaomiCameraOptions _camera;
    private readonly XiaomiWebRtcOptions _options;
    private readonly ILogger<XiaomiWebRtcService> _logger;
    private readonly HttpClient _http = new(new SocketsHttpHandler { AllowAutoRedirect = false, UseProxy = false })
        { Timeout = TimeSpan.FromSeconds(8) };
    private readonly Dictionary<string, PublisherEntry> _publishers = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Peer> _peers = new(StringComparer.Ordinal);
    private readonly CancellationTokenSource _stop = new();
    private readonly Task _monitor;
    private readonly HashSet<Task> _cleanupTasks = [];
    private readonly bool _enabled;
    private readonly string _transport;
    private bool _disposed;

    public XiaomiWebRtcService(XiaomiCredentialCache cache, CameraAccessService access, XiaomiSharedStreams streams,
        XiaomiFfmpegResolver ffmpeg, XiaomiCameraOptions camera, IOptions<XiaomiModuleOptions> module, ILogger<XiaomiWebRtcService> logger)
        : this(cache.GetSessionVersion, access.IsTicketAuthorizedAsync, streams, ffmpeg.ExecutablePath, camera, module.Value, logger)
    {
        _cache = cache;
        _cache.SessionChanged += OnSessionChanged;
    }

    internal XiaomiWebRtcService(Func<long> version, Func<Guid, string, string, CancellationToken, Task<bool>> authorize,
        XiaomiSharedStreams streams, string ffmpeg, XiaomiCameraOptions camera, XiaomiModuleOptions module, ILogger<XiaomiWebRtcService> logger)
    {
        _version = version;
        _authorize = authorize;
        _streams = streams;
        _ffmpeg = ffmpeg;
        _camera = camera;
        _options = module.WebRtc;
        _logger = logger;
        _transport = module.Media.Transport is "auto" or "webrtc" ? module.Media.Transport : "hls";
        _enabled = _options.Enabled && _transport != "hls" && ValidOptions(_options);
        if (_options.Enabled && !_enabled && _transport != "hls")
            logger.LogWarning("摄像头 WebRTC 配置无效，保留 HLS。");
        _monitor = Task.Run(MonitorAsync);
    }

    private Uri BaseUri => new($"http://127.0.0.1:{_options.WhepPort}/");
    private static bool ValidOptions(XiaomiWebRtcOptions options) =>
        options.RtspPort is > 0 and <= 65535 && options.WhepPort is > 0 and <= 65535 &&
        options.RtspPort != options.WhepPort &&
        options.MaxViewersPerStream is > 0 and <= 32 && options.MaxConcurrentPeers is > 0 and <= 64 &&
        options.StunUrls is not null && options.StunUrls.Length <= 4 &&
        options.StunUrls.All(value => ValidIceUrl(value, "stun:")) &&
        (string.IsNullOrWhiteSpace(options.TurnUrl) ? string.IsNullOrEmpty(options.TurnSecret) :
            (ValidIceUrl(options.TurnUrl, "turn:") || ValidIceUrl(options.TurnUrl, "turns:")) && options.TurnSecret is { Length: >= 16 });

    private static bool ValidIceUrl(string? value, string prefix) =>
        value is { Length: > 5 and <= 256 } && value.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) &&
        !value.Any(char.IsWhiteSpace) && !value.Contains('@') && !value.Contains('#');

    public async Task<WebRtcCapabilities> CapabilitiesAsync(CancellationToken cancellationToken)
    {
        var available = _enabled && await ProbeAsync(cancellationToken);
        if (!available) return new WebRtcCapabilities(_transport, false, [], _camera.FastHlsEnabled);
        var ice = new List<WebRtcIceServer>();
        if (_options.StunUrls.Length > 0) ice.Add(new WebRtcIceServer(_options.StunUrls));
        if (_options.TurnUrl is { Length: > 0 } turn && _options.TurnSecret is { } secret)
        {
            var username = $"{DateTimeOffset.UtcNow.Add(XiaomiPlaybackTicketService.AbsoluteLifetime).ToUnixTimeSeconds()}:{Guid.NewGuid():N}";
            var key = Encoding.UTF8.GetBytes(secret);
            try
            {
                // coturn REST 短期凭据，非长期密钥。网关本身按部署文档独立配置。
                var credential = Convert.ToBase64String(HMACSHA1.HashData(key, Encoding.UTF8.GetBytes(username)));
                ice.Add(new WebRtcIceServer([turn], username, credential));
            }
            finally { CryptographicOperations.ZeroMemory(key); }
        }
        return new WebRtcCapabilities(_transport, true, ice.ToArray(), _camera.FastHlsEnabled);
    }

    private async Task<bool> ProbeAsync(CancellationToken ct)
    {
        try
        {
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct);
            deadline.CancelAfter(TimeSpan.FromSeconds(2));
            using var request = new HttpRequestMessage(HttpMethod.Options, new Uri(BaseUri, "meowv-probe/whep"));
            using var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, deadline.Token);
            return response.IsSuccessStatusCode;
        }
        catch (Exception) when (!ct.IsCancellationRequested) { return false; }
    }

    public async Task<WebRtcAnswer> CreateAsync(WebRtcOffer offer, long version, UserIdentity identity, string grantId, CancellationToken ct)
    {
        if (!_enabled || !await ProbeAsync(ct)) throw new XiaomiPlaybackException("实时播放服务不可用，请使用兼容播放。", true);
        var sanitized = offer.Type == "offer" ? WebRtcSdpPolicy.Sanitize(offer.Sdp, _options.AllowLoopbackCandidates) : null;
        if (sanitized is null) throw new ArgumentException("实时播放会话描述无效。");

        string token;
        string hash;
        Peer peer;
        lock (_gate)
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            if (version != _version()) throw new XiaomiPlaybackException("小米登录会话已变更。", false);
            _cleanupTasks.RemoveWhere(item => item.IsCompleted);
            if (_peers.Count + _cleanupTasks.Count >= _options.MaxConcurrentPeers) throw new XiaomiPlaybackCapacityException();
            if (!_publishers.TryGetValue(offer.DeviceFingerprint, out var entry) || entry.Version != version || entry.Publisher.IsStopped)
            {
                if (entry is not null) InvalidatePublisher(entry);
                var lease = _streams.Acquire(offer.DeviceFingerprint, version);
                try
                {
                    entry = new PublisherEntry(offer.DeviceFingerprint, version,
                        new XiaomiRtcPublisher(lease, _camera.MediaProfile, _ffmpeg, _options.RtspPort, _logger));
                    _publishers[offer.DeviceFingerprint] = entry;
                }
                catch { lease.Dispose(); throw; }
            }
            if (_peers.Values.Count(item => ReferenceEquals(item.Publisher, entry)) >= _options.MaxViewersPerStream)
                throw new XiaomiPlaybackCapacityException();
            do
            {
                token = "rt_" + Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
                hash = Hash(token);
            } while (_peers.ContainsKey(hash));
            peer = new Peer(entry, identity, grantId);
            _peers.Add(hash, peer);
        }

        Uri? location = null;
        var sent = false;
        try
        {
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(ct, peer.Cancel.Token, _stop.Token);
            deadline.CancelAfter(TimeSpan.FromSeconds(40));
            await peer.Publisher.Publisher.Started.WaitAsync(deadline.Token);
            _logger.LogInformation("实时媒体编码进程已启动，等待本机 RTSP 发布完成。");
            await MediaMtxRtspReadiness.WaitAsync(_options.RtspPort, peer.Publisher.Publisher.PathName,
                () => peer.Publisher.Publisher.IsStopped, deadline.Token);
            _logger.LogInformation("实时媒体 RTSP 发布已就绪，开始 WHEP 协商。");
            var whepUri = new Uri(BaseUri, peer.Publisher.Publisher.PathName + "/whep");
            string answer;
            while (true)
            {
                deadline.Token.ThrowIfCancellationRequested();
                if (peer.Publisher.Publisher.IsStopped) throw new XiaomiPlaybackException("实时媒体输出已中断。", true);
                using var request = new HttpRequestMessage(HttpMethod.Post, whepUri)
                {
                    Content = new StringContent(sanitized, Encoding.UTF8, "application/sdp")
                };
                sent = true;
                using var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, deadline.Token);
                if (response.StatusCode == HttpStatusCode.NotFound)
                {
                    // RTSP 尚未发布；404 不创建网关 peer。
                    sent = false;
                    await Task.Delay(250, deadline.Token);
                    continue;
                }
                if (response.StatusCode != HttpStatusCode.Created)
                {
                    sent = false;
                    _logger.LogWarning("实时播放网关拒绝协商，HTTP {StatusCode}。", (int)response.StatusCode);
                    throw new XiaomiPlaybackException("实时播放协商失败。", true);
                }
                location = ValidateLocation(whepUri, response.Headers.Location);
                if (location is null) throw new XiaomiPlaybackException("实时播放网关返回无效会话。", true);
                if (response.Content.Headers.ContentType?.MediaType != "application/sdp")
                    throw new XiaomiPlaybackException("实时播放网关响应无效。", true);
                answer = await ReadBoundedAsync(response.Content, deadline.Token);
                break;
            }

            if (!await _authorize(identity.UserId, identity.SessionHash, grantId, deadline.Token))
                throw new UnauthorizedAccessException();
            lock (_gate)
            {
                if (!_peers.TryGetValue(hash, out var current) || !ReferenceEquals(current, peer) ||
                    version != _version() || peer.Publisher.Publisher.IsStopped)
                    throw new UnauthorizedAccessException();
                deadline.Token.ThrowIfCancellationRequested();
                peer.Location = location;
                peer.LastHeartbeat = DateTimeOffset.UtcNow;
                return new WebRtcAnswer("answer", answer, token, "ready", peer.Publisher.Publisher.AudioAvailable, peer.ExpiresAt);
            }
        }
        catch
        {
            lock (_gate)
            {
                // 若请求已发却未拿到可验证 Location，无法证明未创建远端 peer。
                // 必须切断发布路径以确保孤儿 peer 永远无法获取新帧。
                if (sent && location is null) InvalidatePublisher(peer.Publisher);
                else
                {
                    if (location is not null) peer.Location = location;
                    if (_peers.TryGetValue(hash, out var registered) && ReferenceEquals(registered, peer)) Drop(hash, peer);
                    else if (location is not null) TrackCleanup(Task.Run(() => CloseGatewayAsync(peer)));
                }
            }
            throw;
        }
    }

    private Uri? ValidateLocation(Uri whepUri, Uri? value)
    {
        if (value is null || !Uri.TryCreate(whepUri, value, out var location) ||
            location.Scheme != "http" || location.Host != "127.0.0.1" || location.Port != _options.WhepPort ||
            location.UserInfo.Length > 0 || location.Query.Length > 0 || location.Fragment.Length > 0 ||
            !location.AbsolutePath.StartsWith(whepUri.AbsolutePath + "/", StringComparison.Ordinal)) return null;
        var id = location.AbsolutePath[(whepUri.AbsolutePath.Length + 1)..];
        return Guid.TryParseExact(id, "D", out _) ? location : null;
    }

    private static async Task<string> ReadBoundedAsync(HttpContent content, CancellationToken ct)
    {
        if (content.Headers.ContentLength is > 65536) throw new XiaomiPlaybackException("实时播放响应过大。", true);
        using var buffer = new MemoryStream();
        await using var source = await content.ReadAsStreamAsync(ct);
        var bytes = new byte[4096];
        while (true)
        {
            var length = await source.ReadAsync(bytes, ct);
            if (length == 0) break;
            if (buffer.Length + length > 65536) throw new XiaomiPlaybackException("实时播放响应过大。", true);
            buffer.Write(bytes, 0, length);
        }
        return Encoding.UTF8.GetString(buffer.GetBuffer(), 0, (int)buffer.Length);
    }

    private static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    private static bool ValidTicket(string token) => token.Length == 46 && token.StartsWith("rt_", StringComparison.Ordinal) &&
        token[3..].All(c => char.IsAsciiLetterOrDigit(c) || c is '_' or '-');

    public async Task<XiaomiPlaybackPreparation?> HeartbeatAsync(string token, UserIdentity identity, string grantId, CancellationToken ct)
    {
        if (!ValidTicket(token)) return null;
        var hash = Hash(token);
        Peer? peer;
        lock (_gate)
        {
            if (!_peers.TryGetValue(hash, out peer) || peer.Identity != identity || peer.GrantId != grantId || peer.Location is null) return null;
            if (Expired(peer, DateTimeOffset.UtcNow)) { Drop(hash, peer); return null; }
        }

        var authorized = await _authorize(identity.UserId, identity.SessionHash, grantId, ct);
        lock (_gate)
        {
            if (!_peers.TryGetValue(hash, out var current) || !ReferenceEquals(current, peer)) return null;
            if (!authorized || Expired(peer, DateTimeOffset.UtcNow)) { Drop(hash, peer); return null; }
            peer.LastHeartbeat = DateTimeOffset.UtcNow;
            return new XiaomiPlaybackPreparation("ready", null, peer.Publisher.Publisher.AudioAvailable);
        }
    }

    public bool Release(string token, UserIdentity identity, string grantId)
    {
        if (!ValidTicket(token)) return false;
        lock (_gate)
        {
            var hash = Hash(token);
            if (!_peers.TryGetValue(hash, out var peer) || peer.Identity != identity || peer.GrantId != grantId) return false;
            Drop(hash, peer);
            return true;
        }
    }

    public Task<XiaomiMotorStepResult> MotorStepAsync(UserIdentity identity, string grantId, string fingerprint, int operation, CancellationToken ct)
    {
        lock (_gate)
        {
            foreach (var peer in _peers.Values)
                if (peer.Identity == identity && peer.GrantId == grantId && peer.Location is not null &&
                    peer.Publisher.Fingerprint == fingerprint && !Expired(peer, DateTimeOffset.UtcNow))
                    return peer.Publisher.Publisher.MotorStepAsync(operation, ct);
            return Task.FromResult(XiaomiMotorStepResult.NoSession);
        }
    }

    public void RevokeUser(Guid userId, string? sessionHash)
    {
        lock (_gate)
        {
            foreach (var (hash, peer) in _peers.ToArray())
                if (peer.Identity.UserId == userId && (sessionHash is null || peer.Identity.SessionHash == sessionHash)) Drop(hash, peer);
        }
    }

    private void OnSessionChanged(long version)
    {
        lock (_gate)
            foreach (var publisher in _publishers.Values.Where(p => p.Version < version).ToArray()) InvalidatePublisher(publisher);
    }

    private bool Expired(Peer peer, DateTimeOffset now) =>
        now >= peer.ExpiresAt || now - peer.LastHeartbeat > TimeSpan.FromSeconds(45) ||
        peer.Publisher.Version != _version() || peer.Publisher.Publisher.IsStopped;

    private void Drop(string hash, Peer peer)
    {
        _peers.Remove(hash);
        peer.Cancel.Cancel();
        if (peer.Location is not null) TrackCleanup(Task.Run(() => CloseGatewayAsync(peer)));
        if (_peers.Values.All(other => !ReferenceEquals(other.Publisher, peer.Publisher)))
            StopPublisher(peer.Publisher);
    }

    private void StopPublisher(PublisherEntry publisher)
    {
        if (_publishers.TryGetValue(publisher.Fingerprint, out var current) && ReferenceEquals(current, publisher))
            _publishers.Remove(publisher.Fingerprint);
        publisher.Publisher.Dispose();
        TrackCleanup(publisher.Publisher.Completion);
    }

    private void InvalidatePublisher(PublisherEntry publisher)
    {
        foreach (var (hash, peer) in _peers.ToArray())
            if (ReferenceEquals(peer.Publisher, publisher)) Drop(hash, peer);
        StopPublisher(publisher);
    }

    private async Task CloseGatewayAsync(Peer peer)
    {
        if (peer.Location is not { } location) return;
        try
        {
            using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(2));
            using var response = await _http.DeleteAsync(location, deadline.Token);
            if (response.IsSuccessStatusCode || response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone) return;
        }
        catch (Exception exception) { _logger.LogWarning("实时会话回收失败，类型 {ExceptionType}", exception.GetType().Name); }
        // 删除请求无法确认时，停止该随机发布路径，避免已撤权连接继续收帧。
        lock (_gate) InvalidatePublisher(peer.Publisher);
    }

    private void TrackCleanup(Task task)
    {
        // 调用时持有 _gate；已完成任务无需留在回收集合。
        _cleanupTasks.RemoveWhere(item => item.IsCompleted);
        if (!task.IsCompleted) _cleanupTasks.Add(task);
    }

    private async Task MonitorAsync()
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        try
        {
            while (await timer.WaitForNextTickAsync(_stop.Token))
            {
                KeyValuePair<string, Peer>[] peers;
                lock (_gate) peers = _peers.ToArray();
                await Task.WhenAll(peers.Select(async item =>
                {
                    var (hash, peer) = item;
                    var authorized = false;
                    try
                    {
                        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
                        deadline.CancelAfter(TimeSpan.FromSeconds(3));
                        bool current;
                        lock (_gate) current = !Expired(peer, DateTimeOffset.UtcNow);
                        if (current)
                            authorized = await _authorize(peer.Identity.UserId, peer.Identity.SessionHash, peer.GrantId, deadline.Token);
                    }
                    catch (Exception) { /* fail closed */ }
                    lock (_gate)
                        if (_peers.TryGetValue(hash, out var current) && ReferenceEquals(current, peer) &&
                            (!authorized || Expired(peer, DateTimeOffset.UtcNow))) Drop(hash, peer);
                }));
            }
        }
        catch (OperationCanceledException) when (_stop.IsCancellationRequested) { }
    }

    public async ValueTask DisposeAsync()
    {
        Task[] tasks;
        lock (_gate)
        {
            if (!_disposed)
            {
                _disposed = true;
                if (_cache is not null) _cache.SessionChanged -= OnSessionChanged;
                _stop.Cancel();
                foreach (var publisher in _publishers.Values.ToArray()) InvalidatePublisher(publisher);
            }
            tasks = _cleanupTasks.ToArray();
        }
        await _monitor;
        await Task.WhenAll(tasks);
        _http.Dispose();
    }

    private sealed record PublisherEntry(string Fingerprint, long Version, XiaomiRtcPublisher Publisher);
    private sealed class Peer(PublisherEntry publisher, UserIdentity identity, string grantId)
    {
        public PublisherEntry Publisher { get; } = publisher;
        public UserIdentity Identity { get; } = identity;
        public string GrantId { get; } = grantId;
        public DateTimeOffset ExpiresAt { get; } = DateTimeOffset.UtcNow.Add(XiaomiPlaybackTicketService.AbsoluteLifetime);
        public DateTimeOffset LastHeartbeat { get; set; } = DateTimeOffset.UtcNow;
        public Uri? Location { get; set; }
        public CancellationTokenSource Cancel { get; } = new();
    }
}
