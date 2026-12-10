using System.Threading.Channels;

namespace Meowv.Api.Chat.Realtime;

internal sealed class ChatBroadcastQueue
{
    private readonly SemaphoreSlim _capacity = new(128, 128);

    private readonly Channel<Broadcast> _queue = Channel.CreateBounded<Broadcast>(new BoundedChannelOptions(128)
    {
        SingleReader = true,
        FullMode = BoundedChannelFullMode.Wait
    });

    private volatile bool _stopping;

    internal Reservation Reserve()
    {
        if (_stopping || !_capacity.Wait(0)) throw new ChatException("chat_busy", "实时消息繁忙，请稍后重试。", 503);
        return new Reservation(this);
    }

    internal IAsyncEnumerable<Broadcast> ReadAllAsync(CancellationToken cancellationToken)
    {
        return _queue.Reader.ReadAllAsync(cancellationToken);
    }

    internal void Release()
    {
        _capacity.Release();
    }

    internal void StopAccepting()
    {
        _stopping = true;
        _queue.Writer.TryComplete();
    }

    internal void DiscardPending()
    {
        while (_queue.Reader.TryRead(out _))
            Release();
    }

    internal sealed record Broadcast(string Event, object Payload, string CorrelationId);

    internal sealed class Reservation(ChatBroadcastQueue owner) : IDisposable
    {
        private bool _used;

        public void Dispose()
        {
            if (_used) return;
            _used = true;
            owner.Release();
        }

        public void Publish(string eventName, object payload)
        {
            if (_used) throw new InvalidOperationException("广播预留已使用。");
            _used = true;
            if (!owner._queue.Writer.TryWrite(new Broadcast(eventName, payload, ChatDiagnostics.CorrelationId)))
                owner.Release();
        }
    }
}