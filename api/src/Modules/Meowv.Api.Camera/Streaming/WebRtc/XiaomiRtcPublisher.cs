using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using Meowv.Api.Camera.Streaming.Shared;

namespace Meowv.Api.Camera.Streaming.WebRtc;

/// <summary>共享 FFmpeg RTSP 输出；仅一个本机媒体网关发布路径，不向客户端暴露。</summary>
internal sealed class XiaomiRtcPublisher : IDisposable
{
    private readonly XiaomiSharedStreams.Lease _lease;
    private readonly XiaomiMediaProfile _profile;
    private readonly string _executable;
    private readonly string _url;
    private readonly ILogger _logger;
    private readonly CancellationTokenSource _stop = new();
    private int _stopped;
    private int _diagnosticLogged;

    public XiaomiRtcPublisher(XiaomiSharedStreams.Lease lease, XiaomiMediaProfile profile, string executable, int port, ILogger logger)
    {
        _lease = lease;
        _profile = profile;
        _executable = executable;
        _logger = logger;
        PathName = "meowv-" + Guid.NewGuid().ToString("N");
        _url = $"rtsp://127.0.0.1:{port}/{PathName}";
        Completion = Task.Run(PumpAsync);
    }

    public string PathName { get; }
    public Task Completion { get; }
    private readonly TaskCompletionSource _started = new(TaskCreationOptions.RunContinuationsAsynchronously);
    public Task Started => _started.Task;
    public bool IsStopped => Volatile.Read(ref _stopped) != 0 || Completion.IsCompleted || _lease.IsClosed;
    public bool AudioAvailable { get; private set; }
    public Task<XiaomiMotorStepResult> MotorStepAsync(int operation, CancellationToken ct) =>
        IsStopped ? Task.FromResult(XiaomiMotorStepResult.NoSession) : _lease.MotorStepAsync(operation, ct);

    private async Task PumpAsync()
    {
        Process? process = null;
        XiaomiFfmpegMediaInput? input = null;
        var startup = new Queue<Cs2MediaPacket>();
        var watch = new Stopwatch();
        var bytes = 0;
        Cs2MediaPacket? firstVideo = null;
        Cs2MediaPacket? firstAudio = null;
        try
        {
            await foreach (var packet in _lease.ReadMediaFramesAsync(_stop.Token))
            {
                if (process is null)
                {
                    watch.Start();
                    if (packet.IsVideo) firstVideo ??= packet;
                    if (packet.IsAudio) firstAudio ??= packet;
                    startup.Enqueue(packet);
                    bytes += packet.Payload.Length;
                    if (firstVideo is null)
                    {
                        if (bytes > 8 * 1024 * 1024) throw new XiaomiPlaybackException("实时视频尚未收到视频帧。", true);
                        continue;
                    }

                    // 不因缺少音频无限等待；兼容 HLS 保留原音频探测策略。
                    if (firstAudio is null && watch.Elapsed < TimeSpan.FromSeconds(3.5) && bytes < 8 * 1024 * 1024) continue;
                    if (firstAudio is not null)
                    {
                        input = new XiaomiFfmpegMediaInput(firstAudio.CodecId, firstAudio.AudioSampleRate,
                            Math.Min(firstVideo.TimestampMilliseconds, firstAudio.TimestampMilliseconds), firstAudio.TimestampMilliseconds);
                        input.Start();
                    }

                    process = Process.Start(BuildStartInfo(firstVideo.CodecId, input)) ??
                              throw new XiaomiPlaybackException("无法启动实时媒体输出。", true);
                    AudioAvailable = input is not null;
                    _ = DrainAsync(process.StandardError, true);
                    _ = DrainAsync(process.StandardOutput, false);
                    _started.TrySetResult();
                    while (startup.TryDequeue(out var pending)) await FeedAsync(process, input, pending, _stop.Token);
                }
                else
                {
                    if (process.HasExited)
                    {
                        CryptographicOperations.ZeroMemory(packet.Payload);
                        throw new XiaomiPlaybackException("实时媒体输出已结束。", true);
                    }
                    await FeedAsync(process, input, packet, _stop.Token);
                }
            }
        }
        catch (OperationCanceledException) when (_stop.IsCancellationRequested)
        {
            // 主动停播。
        }
        catch (Exception exception)
        {
            _logger.LogWarning("实时媒体输出结束，类型 {ExceptionType}", exception.GetType().Name);
        }
        finally
        {
            _started.TrySetCanceled();
            foreach (var packet in startup) CryptographicOperations.ZeroMemory(packet.Payload);
            if (input is not null) await input.DisposeAsync();
            if (process is not null)
            {
                try
                {
                    if (process.HasExited && !_stop.IsCancellationRequested)
                        _logger.LogWarning("实时媒体 FFmpeg 已退出，退出码 {ExitCode}。", process.ExitCode);
                    if (!process.HasExited) process.Kill(true);
                    await process.WaitForExitAsync();
                }
                catch (Exception exception)
                {
                    _logger.LogWarning("实时媒体进程清理异常，类型 {ExceptionType}", exception.GetType().Name);
                }
                finally { process.Dispose(); }
            }
            _lease.Dispose();
            Interlocked.Exchange(ref _stopped, 1);
        }
    }

    private ProcessStartInfo BuildStartInfo(int codec, XiaomiFfmpegMediaInput? input)
    {
        var info = new ProcessStartInfo(_executable)
        {
            UseShellExecute = false, RedirectStandardInput = input is null,
            RedirectStandardError = true, RedirectStandardOutput = true, CreateNoWindow = true
        };
        void Add(params string[] values)
        {
            foreach (var value in values) info.ArgumentList.Add(value);
        }

        Add("-hide_banner", "-loglevel", "warning", "-fflags", "+genpts", "-probesize", "131072",
            "-analyzeduration", "500000", "-thread_queue_size", "128", "-f", codec == 5 ? "hevc" : "h264", "-i", input?.VideoUrl ?? "pipe:0");
        if (input is not null)
        {
            Add("-thread_queue_size", "128", "-f", input.AudioFormat);
            if (input.AudioCodec != 1032) Add("-ar", input.AudioSampleRate.ToString(CultureInfo.InvariantCulture), "-ac", "1");
            Add("-i", input.AudioUrl, "-map", "0:v:0", "-map", "1:a:0", "-c:a", "libopus", "-application", "lowdelay",
                "-ar", "48000", "-ac", "1", "-b:a", "64k",
                "-af", $"asetpts=N/SR/TB+{input.AudioOffsetSeconds.ToString("F3", CultureInfo.InvariantCulture)}/TB,aresample=async=1:first_pts=0");
        }
        else Add("-an");

        // 未掌握实际摄像头 profile/GOP，不盲目透传；保持共享的兼容 H.264 输出。
        Add("-c:v", "libx264", "-preset", _profile.EncoderPreset, "-tune", "zerolatency", "-profile:v", "baseline",
            "-pix_fmt", "yuv420p", "-bf", "0",
            "-vf", $"scale=w='min(iw,{_profile.MaximumWidth})':h='min(ih,{_profile.MaximumHeight})':force_original_aspect_ratio=decrease:force_divisible_by=2",
            "-fpsmax", _profile.MaximumFramesPerSecond.ToString(CultureInfo.InvariantCulture), "-b:v", $"{_profile.TargetBitrateKbps}k",
            "-maxrate", $"{_profile.PeakBitrateKbps}k", "-bufsize", $"{_profile.PeakBitrateKbps}k",
            "-force_key_frames", "expr:gte(t,n_forced*1)",
            "-f", "rtsp", "-rtsp_transport", "tcp", "-muxdelay", "0", _url);
        return info;
    }

    private static async Task FeedAsync(Process process, XiaomiFfmpegMediaInput? input, Cs2MediaPacket packet, CancellationToken ct)
    {
        if (input is not null)
        {
            input.Enqueue(packet);
            return;
        }
        try
        {
            if (packet.IsVideo) await process.StandardInput.BaseStream.WriteAsync(packet.Payload, ct);
        }
        finally { CryptographicOperations.ZeroMemory(packet.Payload); }
    }

    private async Task DrainAsync(StreamReader reader, bool diagnostic)
    {
        // 仅输出固定的故障分类，不记录 FFmpeg 原始行（可能包含私密媒体地址）。
        try
        {
            while (await reader.ReadLineAsync() is { } line)
            {
                if (!diagnostic || _stop.IsCancellationRequested) continue;
                var category = ClassifyDiagnostic(line);
                if (category is not null && Interlocked.Exchange(ref _diagnosticLogged, 1) == 0)
                    _logger.LogWarning("实时媒体 FFmpeg 诊断：{Category}。", category);
            }
        }
        catch (Exception) { }
    }

    internal static string? ClassifyDiagnostic(string line)
    {
        bool Has(string pattern) => line.Contains(pattern, StringComparison.OrdinalIgnoreCase);
        if (Has("connection refused") || Has("could not connect") || Has("connection timed out") || Has("10061"))
            return "network_connect_failed";
        if (Has("401 Unauthorized") || Has("403 Forbidden") || Has("permission denied")) return "permission_denied";
        if (Has("unknown encoder") || Has("encoder not found") || Has("error while opening encoder"))
            return "encoder_unavailable";
        if (Has("unrecognized option") || Has("option not found")) return "option_unsupported";
        if (Has("could not write header") || Has("error opening output") || Has("method ANNOUNCE failed") || Has("method RECORD failed"))
            return "rtsp_output_failed";
        if (Has("invalid data found") || Has("error opening input") || Has("could not find codec parameters"))
            return "media_input_invalid";
        return null;
    }

    public void Dispose()
    {
        if (Interlocked.Exchange(ref _stopped, 1) == 0)
        {
            _stop.Cancel();
            _lease.Dispose();
        }
    }
}
