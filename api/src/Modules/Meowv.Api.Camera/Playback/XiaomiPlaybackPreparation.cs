namespace Meowv.Api.Camera.Playback;

internal sealed record XiaomiPlaybackPreparation(string Status, string? Error, bool AudioAvailable)
{
    public static XiaomiPlaybackPreparation Stopped { get; } = new("stopped", null, false);
}