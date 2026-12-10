using System.Globalization;

namespace Meowv.Api.Chat.Moderation;

internal sealed class ModerationService(ChatService messages, MessageStore store, ChatBroadcastQueue broadcasts, TimeProvider clock)
{
    internal async Task<bool> DeleteAsync(long id, bool purge, CallerContext caller, CancellationToken cancellationToken)
    {
        var target = id.ToString(CultureInfo.InvariantCulture);
        var deletedAt = clock.GetUtcNow();
        await messages.Gate.WaitAsync(cancellationToken);
        try
        {
            using var reservation = broadcasts.Reserve();
            cancellationToken.ThrowIfCancellationRequested();
            if (!store.DeleteMessage(target, purge, deletedAt, Actor(caller), purge ? "admin_purge" : "admin_delete", out var revision, out _))
                return false;

            reservation.Publish("message.deleted", new ChatDeleted(target, deletedAt, purge, checked((int)revision)));
            return true;
        }
        finally
        {
            messages.Gate.Release();
        }
    }

    internal async Task<ChatMessage?> RestoreAsync(long id, CallerContext caller, CancellationToken cancellationToken)
    {
        var target = id.ToString(CultureInfo.InvariantCulture);
        await messages.Gate.WaitAsync(cancellationToken);
        try
        {
            using var reservation = broadcasts.Reserve();
            cancellationToken.ThrowIfCancellationRequested();
            var message = store.RestoreMessage(target, Actor(caller), "admin_restore");
            if (message is not null) reservation.Publish("message.restored", message);
            return message;
        }
        finally
        {
            messages.Gate.Release();
        }
    }

    private static string Actor(CallerContext caller)
    {
        return caller.AccessCodeVersion is { } version ? "access_code_v" + version.ToString(CultureInfo.InvariantCulture) : "unknown";
    }
}