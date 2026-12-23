namespace Meowv.Api.Camera.Streaming.FFmpeg;

internal sealed class XiaomiMediaOptions
{
    public bool FastHlsEnabled { get; set; }
    public string Transport { get; set; } = "hls";
    public string Profile { get; set; } = "server";
}