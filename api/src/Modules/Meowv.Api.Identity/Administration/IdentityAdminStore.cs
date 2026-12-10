using System.Globalization;

namespace Meowv.Api.Identity.Administration;

internal sealed class IdentityAdminStore(IdentityDatabase database)
{
    internal async Task<IdentityUserPage> ListUsersAsync(string? query, string? cursor, int limit, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        var conditions = new List<string>();
        if (!string.IsNullOrWhiteSpace(query)) conditions.Add("(email LIKE $query ESCAPE '\\' OR COALESCE(display_name,'') LIKE $query ESCAPE '\\')");
        if (cursor is not null) conditions.Add("id < $cursor");
        command.CommandText = $"""
                               SELECT id,email,display_name,created_at,avatar_revision,avatar_path
                               FROM identity_users
                               {(conditions.Count == 0 ? "" : "WHERE " + string.Join(" AND ", conditions))}
                               ORDER BY id DESC LIMIT $limit;
                               """;
        command.Parameters.AddWithValue("$limit", limit + 1);
        if (!string.IsNullOrWhiteSpace(query))
            command.Parameters.AddWithValue("$query", "%" + query.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%");
        if (cursor is not null) command.Parameters.AddWithValue("$cursor", cursor);

        var items = new List<IdentityUserSummary>();
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        while (await reader.ReadAsync(cancellationToken))
            items.Add(new IdentityUserSummary(
                Guid.Parse(reader.GetString(0)), reader.GetString(1), reader.IsDBNull(2) ? null : reader.GetString(2),
                DateTimeOffset.Parse(reader.GetString(3), CultureInfo.InvariantCulture),
                reader.GetInt64(4), !reader.IsDBNull(5)));

        var next = items.Count > limit ? items[^1].Id.ToString("D") : null;
        if (items.Count > limit) items.RemoveAt(items.Count - 1);
        return new IdentityUserPage([.. items], next);
    }

    internal async Task<IdentityStatsResponse> GetStatsAsync(DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        command.CommandText = """
                              WITH codes AS (SELECT * FROM identity_login_challenges WHERE created_at>=$cutoff)
                              SELECT (SELECT COUNT(*) FROM identity_users),
                                     (SELECT COUNT(*) FROM identity_users WHERE avatar_path IS NOT NULL),
                                     (SELECT COUNT(*) FROM identity_sessions),
                                     (SELECT COUNT(*) FROM identity_sessions WHERE revoked_at IS NULL AND expires_at>$now),
                                     (SELECT COUNT(*) FROM identity_sessions WHERE revoked_at IS NULL AND expires_at<=$now),
                                     (SELECT COUNT(*) FROM identity_sessions WHERE revoked_at IS NOT NULL),
                                     (SELECT COUNT(*) FROM codes WHERE delivery='sent'),
                                     (SELECT COUNT(*) FROM codes WHERE delivery='failed'),
                                     (SELECT COUNT(*) FROM codes WHERE delivery='sent' AND consumed_at IS NULL AND invalidated_at IS NULL AND expires_at>$now AND attempts<5),
                                     (SELECT COUNT(*) FROM codes WHERE consumed_at IS NOT NULL),
                                     (SELECT COUNT(*) FROM codes WHERE delivery='sent' AND consumed_at IS NULL AND expires_at<=$now);
                              """;
        command.Parameters.AddWithValue("$now", now.ToUniversalTime().ToString("O"));
        command.Parameters.AddWithValue("$cutoff", now.AddHours(-IdentityStore.ChallengeRetentionHours).ToUniversalTime().ToString("O"));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        await reader.ReadAsync(cancellationToken);
        return new IdentityStatsResponse(reader.GetInt64(0), reader.GetInt64(1), reader.GetInt64(2), reader.GetInt64(3),
            reader.GetInt64(4), reader.GetInt64(5), reader.GetInt64(6), reader.GetInt64(7), reader.GetInt64(8),
            reader.GetInt64(9), reader.GetInt64(10), IdentityStore.ChallengeRetentionHours);
    }
}