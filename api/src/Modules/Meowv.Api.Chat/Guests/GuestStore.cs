using static Meowv.Api.Chat.Persistence.ChatSql;

namespace Meowv.Api.Chat.Guests;

internal sealed class GuestStore(SqliteConnectionFactory database, ChatOptions options)
{
    internal ChatSession? FindSession(string tokenHash)
    {
        using var connection = database.OpenConnection();
        using var command = Command(connection, "SELECT guest_id, nickname, avatar_seed, expires_at, revoked_at FROM chat_guest_sessions WHERE token_hash=$hash", ("$hash", tokenHash));
        using var reader = command.ExecuteReader();
        return reader.Read() ? new ChatSession(tokenHash, new ChatGuest(reader.GetString(0), reader.GetString(1), reader.GetString(2)), Parse(reader.GetString(3)), OptionalTime(reader, 4)) : null;
    }

    internal ChatSession CreateSession(string tokenHash, string nickname)
    {
        var now = DateTimeOffset.UtcNow;
        var session = new ChatSession(tokenHash, new ChatGuest(Guid.NewGuid().ToString(), nickname, Guid.NewGuid().ToString("N")[..12]), now.AddDays(options.SessionDays), null);
        using var connection = database.OpenConnection();
        using var command = Command(connection, "INSERT INTO chat_guest_sessions(guest_id,token_hash,nickname,avatar_seed,created_at,expires_at) VALUES($id,$hash,$name,$avatar,$now,$expires)",
            ("$id", session.Guest.Id), ("$hash", tokenHash), ("$name", nickname), ("$avatar", session.Guest.AvatarSeed), ("$now", Time(now)), ("$expires", Time(session.ExpiresAt)));
        command.ExecuteNonQuery();
        return session;
    }

    internal ChatSession? RenameSession(string tokenHash, string nickname)
    {
        using var connection = database.OpenConnection();
        using var command = Command(connection,
            "UPDATE chat_guest_sessions SET nickname=$name WHERE token_hash=$hash AND revoked_at IS NULL AND expires_at > $now;",
            ("$name", nickname), ("$hash", tokenHash), ("$now", Time(DateTimeOffset.UtcNow)));
        return command.ExecuteNonQuery() == 0 ? null : FindSession(tokenHash);
    }

    internal void Revoke(string hash)
    {
        using var connection = database.OpenConnection();
        using var command = Command(connection, "UPDATE chat_guest_sessions SET revoked_at=$now WHERE token_hash=$hash", ("$hash", hash), ("$now", Time(DateTimeOffset.UtcNow)));
        command.ExecuteNonQuery();
    }

    public ChatGuest? PublicGuest(string guestId)
    {
        using var connection = database.OpenConnection();
        using var command = Command(connection, "SELECT guest_id,nickname_snapshot,avatar_seed_snapshot FROM chat_messages WHERE guest_id=$guest" + (options.MessageCleanupEnabled ? " AND created_at >= $cutoff" : "") + " ORDER BY id DESC LIMIT 1", ("$guest", guestId));
        if (options.MessageCleanupEnabled) command.Parameters.AddWithValue("$cutoff", Time(DateTimeOffset.UtcNow.AddDays(-options.RetentionDays)));
        using var reader = command.ExecuteReader();
        return reader.Read() ? new ChatGuest(reader.GetString(0), reader.GetString(1), reader.GetString(2)) : null;
    }

    public ChatGuest[] RecentGuests()
    {
        using var connection = database.OpenConnection();
        using var command = Command(connection, "SELECT guest_id,nickname_snapshot,avatar_seed_snapshot FROM chat_messages WHERE deleted_at IS NULL" + (options.MessageCleanupEnabled ? " AND created_at >= $cutoff" : "") + " ORDER BY id DESC LIMIT 200");
        if (options.MessageCleanupEnabled) command.Parameters.AddWithValue("$cutoff", Time(DateTimeOffset.UtcNow.AddDays(-options.RetentionDays)));
        using var reader = command.ExecuteReader();
        var guests = new List<ChatGuest>();
        var seen = new HashSet<string>();
        while (reader.Read())
            if (seen.Add(reader.GetString(0)))
                guests.Add(new ChatGuest(reader.GetString(0), reader.GetString(1), reader.GetString(2)));
        return [.. guests.Take(100)];
    }
}