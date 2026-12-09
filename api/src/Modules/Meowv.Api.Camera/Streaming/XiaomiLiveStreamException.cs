namespace Meowv.Api.Camera.Streaming;

internal sealed class XiaomiLiveStreamException(string message, bool retryable) : Exception(message)
{
    public bool Retryable { get; } = retryable;
}