namespace Meowv.Api.Camera.Playback;

internal sealed record XiaomiPlaybackSessionResponse(string PlaylistUrl, string Status, string StatusUrl, bool AudioAvailable, bool FastHlsEnabled = false);