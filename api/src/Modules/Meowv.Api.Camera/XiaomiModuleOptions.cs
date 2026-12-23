using Meowv.Api.Camera.Streaming.WebRtc;

namespace Meowv.Api.Camera;

internal sealed class XiaomiModuleOptions
{
    internal const string SectionName = "Modules:Camera";

    public bool Enabled { get; set; } = true;
    public string? SessionKey { get; set; }
    public int MaxConcurrentStreams { get; set; } = 2;
    public XiaomiWebRtcOptions WebRtc { get; set; } = new();
    public XiaomiMediaOptions Media { get; set; } = new();

    internal static bool IsDisabled(IConfiguration configuration)
    {
        return bool.TryParse(configuration[$"{SectionName}:Enabled"], out var enabled) && !enabled;
    }
}