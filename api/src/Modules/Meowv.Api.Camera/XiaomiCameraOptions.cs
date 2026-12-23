namespace Meowv.Api.Camera;

internal sealed class XiaomiCameraOptions(IOptions<XiaomiModuleOptions> module, IOptions<FfmpegOptions> ffmpeg, ApiPaths paths)
{
    public int MaxConcurrentStreams { get; } = module.Value.MaxConcurrentStreams > 0
        ? module.Value.MaxConcurrentStreams
        : throw new InvalidOperationException("Modules:Camera:MaxConcurrentStreams 必须大于 0。");

    public string? FfmpegPath { get; } = string.IsNullOrWhiteSpace(ffmpeg.Value.Path) ? null : paths.Resolve(ffmpeg.Value.Path);
    public string TempDirectory { get; } = Path.GetTempPath();
    public bool FastHlsEnabled { get; } = module.Value.Media.FastHlsEnabled;
    public XiaomiMediaProfile MediaProfile { get; } = XiaomiMediaProfile.Resolve(module.Value.Media.Profile);
}