namespace Meowv.Api.Camera.Playback;

internal readonly record struct XiaomiPlaybackTarget(string DeviceFingerprint, long SessionVersion, Guid StreamId);