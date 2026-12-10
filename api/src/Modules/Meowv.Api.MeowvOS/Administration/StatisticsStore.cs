namespace Meowv.Api.MeowvOS.Administration;

internal sealed class StatisticsStore(MeowvOSDatabase database)
{
    internal async Task<SetupStatsResponse> GetStatsAsync(DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        command.CommandText = """
                              WITH RECURSIVE items(value) AS (
                                SELECT item.value FROM meowvos_layouts, json_each(meowvos_layouts.json,'$.pages') page, json_each(page.value) item
                                UNION ALL
                                SELECT child.value FROM items, json_each(items.value,'$.children') child
                              ), codes AS (SELECT * FROM meowvos_login_challenges WHERE created_at>=$cutoff)
                              SELECT (SELECT COUNT(*) FROM meowvos_users),
                                     (SELECT COUNT(*) FROM meowvos_users WHERE avatar_path IS NOT NULL),
                                     (SELECT COUNT(*) FROM meowvos_sessions),
                                     (SELECT COUNT(*) FROM meowvos_sessions WHERE revoked_at IS NULL AND expires_at>$now),
                                     (SELECT COUNT(*) FROM meowvos_sessions WHERE revoked_at IS NULL AND expires_at<=$now),
                                     (SELECT COUNT(*) FROM meowvos_sessions WHERE revoked_at IS NOT NULL),
                                     (SELECT COUNT(*) FROM codes WHERE delivery='sent'),
                                     (SELECT COUNT(*) FROM codes WHERE delivery='failed'),
                                     (SELECT COUNT(*) FROM codes WHERE delivery='sent' AND consumed_at IS NULL AND invalidated_at IS NULL AND expires_at>$now AND attempts<5),
                                     (SELECT COUNT(*) FROM codes WHERE consumed_at IS NOT NULL),
                                     (SELECT COUNT(*) FROM codes WHERE delivery='sent' AND consumed_at IS NULL AND expires_at<=$now),
                                     (SELECT COUNT(*) FROM meowvos_layouts),
                                     (SELECT COUNT(*) FROM items),
                                     (SELECT COUNT(*) FROM meowvos_preferences);
                              """;
        command.Parameters.AddWithValue("$now", now.ToString("O"));
        command.Parameters.AddWithValue("$cutoff", now.AddHours(-IdentityStore.ChallengeRetentionHours).ToString("O"));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        await reader.ReadAsync(cancellationToken);
        return new SetupStatsResponse(reader.GetInt64(0), reader.GetInt64(1), reader.GetInt64(2), reader.GetInt64(3),
            reader.GetInt64(4), reader.GetInt64(5), reader.GetInt64(6), reader.GetInt64(7), reader.GetInt64(8),
            reader.GetInt64(9), reader.GetInt64(10), reader.GetInt64(11), reader.GetInt64(12), reader.GetInt64(13),
            IdentityStore.ChallengeRetentionHours);
    }
}