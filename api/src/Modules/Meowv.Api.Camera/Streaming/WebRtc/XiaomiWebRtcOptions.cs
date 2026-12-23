namespace Meowv.Api.Camera.Streaming.WebRtc;

internal sealed class XiaomiWebRtcOptions
{
    public bool Enabled { get; set; }
    // MediaMTX 的 RTSP 与 WHEP HTTP 监听仅在本机；不会向浏览器返回这些地址。
    public int RtspPort { get; set; } = 8554;
    public int WhepPort { get; set; } = 8889;
    public int MaxViewersPerStream { get; set; } = 4;
    public int MaxConcurrentPeers { get; set; } = 8;
    public bool AllowLoopbackCandidates { get; set; }
    public string[] StunUrls { get; set; } = [];
    public string? TurnUrl { get; set; }
    public string? TurnSecret { get; set; }
}
