namespace Meowv.Api.Camera.Streaming.WebRtc;

internal sealed record WebRtcCapabilities(string Transport, bool WebRtcAvailable, WebRtcIceServer[] IceServers, bool FastHlsEnabled);
