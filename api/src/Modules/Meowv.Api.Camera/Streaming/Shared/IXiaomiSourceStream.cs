namespace Meowv.Api.Camera.Streaming.Shared;

internal interface IXiaomiSourceStream : IAsyncDisposable
{
    string Model { get; }
    IAsyncEnumerable<Cs2MediaPacket> ReadMediaFramesAsync(CancellationToken cancellationToken);
    Task MotorStepAsync(int operation, CancellationToken cancellationToken);
}
