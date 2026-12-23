using Meowv.Api.Camera.Streaming.Shared;
using Meowv.Api.Camera.Streaming.WebRtc;

namespace Meowv.Api.Camera;

internal sealed class XiaomiModuleRuntime(IServiceProvider services, ILogger<XiaomiModuleRuntime> logger, IConfiguration configuration) : IHostedService
{
    private string? _failureReason;
    private XiaomiHlsService? _hls;
    private XiaomiWebRtcService? _rtc;
    private volatile ModuleState _state = XiaomiModuleOptions.IsDisabled(configuration) ? ModuleState.Disabled : ModuleState.Initializing;
    public ModuleState State => _state;

    public string Status => State.ToStatus();
    public bool IsReady => State.CanServe();
    public string? FailureReason => Volatile.Read(ref _failureReason);

    public Task StartAsync(CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (State == ModuleState.Disabled) return Task.CompletedTask;

        var stage = "配置校验";
        try
        {
            var options = services.GetRequiredService<XiaomiCameraOptions>();
            stage = "云会话密钥与数据库初始化";
            services.GetRequiredService<XiaomiCredentialCache>().Initialize();
            stage = "FFmpeg 预检";
            var ffmpeg = services.GetRequiredService<XiaomiFfmpegResolver>();
            stage = "媒体服务初始化";
            _hls = services.GetRequiredService<XiaomiHlsService>();
            _rtc = services.GetRequiredService<XiaomiWebRtcService>();
            logger.LogInformation("小米摄像头模块已就绪，FFmpeg 来源：{Source}，媒体档位：{Profile}", ffmpeg.Source, options.MediaProfile.Name);
            logger.LogInformation(
                "媒体档位配置：{Profile}，最大画幅 {MaximumWidth}x{MaximumHeight}，帧率目标上限 {MaximumFps} fps，目标/峰值码率 {TargetBitrate}/{PeakBitrate} kbps，编码预设 {Preset}",
                options.MediaProfile.Name, options.MediaProfile.MaximumWidth, options.MediaProfile.MaximumHeight,
                options.MediaProfile.MaximumFramesPerSecond, options.MediaProfile.TargetBitrateKbps,
                options.MediaProfile.PeakBitrateKbps, options.MediaProfile.EncoderPreset);
            Volatile.Write(ref _failureReason, null);
            _state = ModuleState.Ready;
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
        {
            var reason = exception is ApiDatabaseSchemaException schema
                ? $"摄像头数据库结构不兼容：当前版本 {schema.ActualVersion}，程序要求版本 {schema.ExpectedVersion}。请先备份，再重新初始化摄像头数据库结构并登录小米账号。"
                : $"小米摄像头模块在“{stage}”阶段初始化失败，请检查对应配置。";
            Volatile.Write(ref _failureReason, reason);
            logger.LogError("{Reason} 错误类型：{ExceptionType}", reason, exception.GetType().Name);
            _state = ModuleState.Faulted;
        }

        return Task.CompletedTask;
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        _state = ModuleState.Stopping;
        if (_rtc is not null) await _rtc.DisposeAsync();
        if (_hls is not null)
        {
            await _hls.StopAsync(cancellationToken);
            await services.GetRequiredService<XiaomiSharedStreams>().DisposeAsync();
        }
    }
}