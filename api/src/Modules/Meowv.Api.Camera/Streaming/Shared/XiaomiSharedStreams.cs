using System.Diagnostics;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Threading.Channels;

namespace Meowv.Api.Camera.Streaming.Shared;

/// <summary>每设备与上游会话版本只拥有一个 MISS 生产者。每个输出单独订阅、拥有自己的缓冲区。</summary>
internal sealed class XiaomiSharedStreams : IAsyncDisposable
{
    private readonly Lock _gate = new();
    private readonly XiaomiCredentialCache? _credentials;
    private readonly Func<long> _version;
    private readonly Func<string, long, CancellationToken, Task<IXiaomiSourceStream>> _open;
    private readonly XiaomiPlaybackLimits _limits;
    private readonly ILogger<XiaomiSharedStreams> _logger;
    private readonly Dictionary<string, State> _current = new(StringComparer.Ordinal);
    private readonly HashSet<State> _active = [];
    private bool _stopped;

    public XiaomiSharedStreams(XiaomiCredentialCache credentials, XiaomiLiveStreamService source, XiaomiPlaybackLimits limits, ILogger<XiaomiSharedStreams> logger)
        : this(credentials.GetSessionVersion, async (fingerprint, version, ct) => await source.OpenAsync(fingerprint, version, ct), limits, logger)
    {
        _credentials = credentials;
        _credentials.SessionChanged += StopOlder;
    }

    internal XiaomiSharedStreams(Func<long> version, Func<string, long, CancellationToken, Task<IXiaomiSourceStream>> open,
        XiaomiPlaybackLimits limits, ILogger<XiaomiSharedStreams> logger)
    {
        _version = version;
        _open = open;
        _limits = limits;
        _logger = logger;
    }

    public Lease Acquire(string fingerprint, long sessionVersion)
    {
        lock (_gate)
        {
            ObjectDisposedException.ThrowIf(_stopped, this);
            if (sessionVersion != _version())
                throw new XiaomiPlaybackException("小米登录会话已变更。", false);
            if (!_current.TryGetValue(fingerprint, out var state) || state.Version != sessionVersion || state.Closed)
            {
                if (state is not null) state.Stop();
                if (_active.Count >= _limits.MaxConcurrentStreams) throw new XiaomiPlaybackCapacityException();
                state = new State(fingerprint, sessionVersion);
                _current[fingerprint] = state;
                _active.Add(state);
            }

            var lease = new Lease(this, state);
            state.Subscribers.Add(lease);
            var captured = state;
            state.Completion ??= Task.Run(() => PumpAsync(captured));
            return lease;
        }
    }

    private async Task PumpAsync(State state)
    {
        try
        {
            await using var stream = await _open(state.Fingerprint, state.Version, state.Stopping.Token);
            lock (_gate) state.Stream = stream;
            try
            {
                await foreach (var frame in stream.ReadMediaFramesAsync(state.Stopping.Token))
                {
                    try
                    {
                        lock (_gate)
                        {
                            if (state.Closed) break;
                            var keyframe = state.Headers.Observe(frame);
                            foreach (var lease in state.Subscribers) lease.Publish(frame, keyframe, state.Headers);
                        }
                    }
                    finally
                    {
                        CryptographicOperations.ZeroMemory(frame.Payload);
                    }
                }
            }
            finally
            {
                lock (_gate) state.Stream = null;
            }
        }
        catch (OperationCanceledException) when (state.Stopping.IsCancellationRequested)
        {
        }
        catch (Exception exception)
        {
            _logger.LogWarning("共享摄像头连接结束，类型 {ExceptionType}", exception.GetType().Name);
        }
        finally
        {
            lock (_gate)
            {
                state.Stop();
                _active.Remove(state);
                if (_current.TryGetValue(state.Fingerprint, out var current) && ReferenceEquals(state, current))
                    _current.Remove(state.Fingerprint);
            }
            state.Stopping.Dispose();
        }
    }

    internal void StopOlder(long version)
    {
        lock (_gate)
        {
            foreach (var state in _active)
                if (state.Version < version) state.Stop();
        }
    }

    private void Release(Lease lease)
    {
        lock (_gate)
        {
            var state = lease.OwnerState;
            state.Subscribers.Remove(lease);
            lease.Close();
            if (state.Subscribers.Count == 0 && !state.Closed) state.Stop();
        }
    }

    public async ValueTask DisposeAsync()
    {
        Task[] tasks;
        lock (_gate)
        {
            if (!_stopped)
            {
                _stopped = true;
                if (_credentials is not null) _credentials.SessionChanged -= StopOlder;
                foreach (var state in _active) state.Stop();
                _current.Clear();
            }
            tasks = _active.Select(state => state.Completion ?? Task.CompletedTask).ToArray();
        }

        await Task.WhenAll(tasks);
    }

    internal sealed class State(string fingerprint, long version)
    {
        internal string Fingerprint { get; } = fingerprint;
        internal long Version { get; } = version;
        internal Guid Id { get; } = Guid.NewGuid();
        internal CancellationTokenSource Stopping { get; } = new();
        internal List<Lease> Subscribers { get; } = [];
        internal CameraVideoHeaders Headers { get; } = new();
        internal IXiaomiSourceStream? Stream { get; set; }
        internal Task? Completion { get; set; }
        internal bool Closed { get; private set; }
        internal SemaphoreSlim MotorGate { get; } = new(1, 1);
        internal DateTimeOffset LastMotorStep { get; set; } = DateTimeOffset.MinValue;
        internal void Stop()
        {
            if (Closed) return;
            Closed = true;
            foreach (var subscriber in Subscribers) subscriber.Close();
            Headers.Dispose();
            Stopping.Cancel();
        }
    }

    internal sealed class Lease(XiaomiSharedStreams owner, State state) : IDisposable
    {
        private const int MaxBytes = 8 * 1024 * 1024;
        private readonly Channel<QueuedFrame> _frames = Channel.CreateBounded<QueuedFrame>(new BoundedChannelOptions(256)
        {
            SingleReader = false, SingleWriter = true, FullMode = BoundedChannelFullMode.Wait,
            AllowSynchronousContinuations = false
        });
        private long _queuedBytes;
        private int _closed;
        private bool _waitingForKeyframe = true;
        private int _videoCodec;

        internal State OwnerState { get; } = state;
        public Guid StreamId => OwnerState.Id;
        public bool IsClosed => Volatile.Read(ref _closed) != 0;

        internal void Publish(Cs2MediaPacket packet, bool keyframe, CameraVideoHeaders headers)
        {
            if (IsClosed || packet.Payload.Length == 0 || packet is { IsVideo: false, IsAudio: false }) return;
            if (_waitingForKeyframe && (!packet.IsVideo || !keyframe)) return;
            if (packet.IsVideo)
            {
                if (_videoCodec != 0 && packet.CodecId != _videoCodec)
                {
                    Close();
                    return;
                }
                _videoCodec = packet.CodecId;
            }
            if (Interlocked.Read(ref _queuedBytes) + packet.Payload.Length > MaxBytes)
            {
                Close();
                return;
            }

            var data = _waitingForKeyframe ? headers.CopyWithHeaders(packet.Payload) : packet.Payload.ToArray();
            _waitingForKeyframe = false;
            if (Interlocked.Read(ref _queuedBytes) + data.Length > MaxBytes)
            {
                CryptographicOperations.ZeroMemory(data);
                Close();
                return;
            }
            var copy = packet with { Payload = data };
            Interlocked.Add(ref _queuedBytes, copy.Payload.Length);
            if (_frames.Writer.TryWrite(new QueuedFrame(copy, Stopwatch.GetTimestamp()))) return;
            Interlocked.Add(ref _queuedBytes, -copy.Payload.Length);
            CryptographicOperations.ZeroMemory(copy.Payload);
            // 不丢弃 GOP 中间帧继续播放；切断慢输出，其他订阅者与上游继续。
            Close();
        }

        internal void Close()
        {
            if (Interlocked.Exchange(ref _closed, 1) != 0) return;
            _frames.Writer.TryComplete();
            while (_frames.Reader.TryRead(out var item))
            {
                Interlocked.Add(ref _queuedBytes, -item.Packet.Payload.Length);
                CryptographicOperations.ZeroMemory(item.Packet.Payload);
            }
        }

        public async IAsyncEnumerable<Cs2MediaPacket> ReadMediaFramesAsync([EnumeratorCancellation] CancellationToken cancellationToken)
        {
            await foreach (var item in _frames.Reader.ReadAllAsync(cancellationToken))
            {
                var packet = item.Packet;
                Interlocked.Add(ref _queuedBytes, -packet.Payload.Length);
                if (IsClosed || Stopwatch.GetElapsedTime(item.EnqueuedAt) > TimeSpan.FromSeconds(3))
                {
                    CryptographicOperations.ZeroMemory(packet.Payload);
                    Close();
                    yield break;
                }

                yield return packet;
            }
        }

        public async Task<XiaomiMotorStepResult> MotorStepAsync(int operation, CancellationToken cancellationToken)
        {
            if (IsClosed || !await OwnerState.MotorGate.WaitAsync(0, cancellationToken)) return IsClosed ? XiaomiMotorStepResult.NoSession : XiaomiMotorStepResult.TooFrequent;
            try
            {
                IXiaomiSourceStream? stream;
                lock (owner._gate)
                {
                    stream = IsClosed || OwnerState.Closed ? null : OwnerState.Stream;
                    if (stream is null) return XiaomiMotorStepResult.NoSession;
                    if (DateTimeOffset.UtcNow - OwnerState.LastMotorStep < TimeSpan.FromSeconds(1)) return XiaomiMotorStepResult.TooFrequent;
                }

                if (!string.Equals(stream.Model, "chuangmi.camera.079ac1", StringComparison.Ordinal)) return XiaomiMotorStepResult.UnsupportedModel;
                try
                {
                    await stream.MotorStepAsync(operation, cancellationToken);
                }
                catch (OperationCanceledException) when (IsClosed)
                {
                    return XiaomiMotorStepResult.NoSession;
                }

                lock (owner._gate) OwnerState.LastMotorStep = DateTimeOffset.UtcNow;
                return XiaomiMotorStepResult.Sent;
            }
            finally
            {
                OwnerState.MotorGate.Release();
            }
        }

        private sealed record QueuedFrame(Cs2MediaPacket Packet, long EnqueuedAt);

        public void Dispose() => owner.Release(this);
    }
}
