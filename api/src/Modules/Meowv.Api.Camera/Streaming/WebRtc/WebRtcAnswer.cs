namespace Meowv.Api.Camera.Streaming.WebRtc;

internal sealed record WebRtcAnswer(string Type, string Sdp, string Ticket, string Status, bool AudioAvailable, DateTimeOffset ExpiresAt);
