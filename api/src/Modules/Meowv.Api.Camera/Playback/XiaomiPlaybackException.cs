namespace Meowv.Api.Camera.Playback;

internal sealed class XiaomiPlaybackException(string message, bool retryable) : Exception(message)
{
    public bool Retryable { get; } = retryable;
}