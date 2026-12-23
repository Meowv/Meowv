namespace Meowv.Api.Camera.Streaming.WebRtc;

internal sealed record WebRtcIceServer(string[] Urls, string? Username = null, string? Credential = null);
