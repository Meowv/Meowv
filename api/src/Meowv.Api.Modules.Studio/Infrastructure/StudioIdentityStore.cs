using System.Globalization;
using Microsoft.Data.Sqlite;

namespace Meowv.Api.Modules.Studio.Infrastructure;

internal sealed class StudioIdentityStore(StudioDatabase database) : IStudioIdentityStore
{
    private const string LinkSql = """
        INSERT INTO studio_external_identities(user_id, provider, subject, linked_at)
        SELECT $userId, $provider, $subject, $now FROM studio_users WHERE id=$userId
        ON CONFLICT DO NOTHING;
        """;

    private const string ConfirmLinkSql = """
        SELECT 1 FROM studio_external_identities WHERE user_id=$userId AND provider=$provider AND subject=$subject;
        """;

    private const string UnlinkSql = """
        DELETE FROM studio_external_identities WHERE user_id=$userId AND provider=$provider
        AND EXISTS (
            SELECT 1 FROM studio_users WHERE id=$userId AND length(trim(password_hash)) > 0
              AND ($requireVerifiedEmail=0 OR email_verified=1)
        ) RETURNING 1;
        """;

    private const string LinkExistsSql = """
        SELECT 1 FROM studio_external_identities WHERE user_id=$userId AND provider=$provider;
        """;

    public async Task<Guid?> FindOwnerAsync(string provider, string subject, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT user_id FROM studio_external_identities WHERE provider=$provider AND subject=$subject;";
        command.Parameters.AddWithValue("$provider", provider);
        command.Parameters.AddWithValue("$subject", subject);
        return Guid.TryParse(await command.ExecuteScalarAsync(cancellationToken) as string, out var owner) ? owner : null;
    }

    public async Task<bool> CreateAccountAsync(StudioUser user, string provider, string subject, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        using var transaction = connection.BeginTransaction();
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
            INSERT INTO studio_users(id,username,username_lower,email,password_hash,role,email_verified,email_verified_at,created_at,updated_at)
            VALUES($userId,$username,$username,$email,'','user',$verified,CASE WHEN $verified=1 THEN $now END,$now,$now);
            INSERT INTO studio_external_identities(user_id,provider,subject,linked_at) VALUES($userId,$provider,$subject,$now);
            """;
        command.Parameters.AddWithValue("$userId", user.Id.ToString("D"));
        command.Parameters.AddWithValue("$username", user.Username);
        command.Parameters.AddWithValue("$email", user.Email);
        command.Parameters.AddWithValue("$verified", user.EmailVerified ? 1 : 0);
        command.Parameters.AddWithValue("$provider", provider);
        command.Parameters.AddWithValue("$subject", subject);
        command.Parameters.AddWithValue("$now", user.CreatedAt.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture));
        try
        {
            await command.ExecuteNonQueryAsync(cancellationToken);
            transaction.Commit();
            return true;
        }
        catch (SqliteException error) when (error.SqliteErrorCode == 19)
        {
            return false;
        }
    }

    public async Task<StudioLinkedIdentity[]> ListAsync(Guid userId, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT provider, linked_at FROM studio_external_identities WHERE user_id=$userId ORDER BY provider;";
        command.Parameters.AddWithValue("$userId", userId.ToString("D"));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var links = new List<StudioLinkedIdentity>();
        while (await reader.ReadAsync(cancellationToken))
            links.Add(new StudioLinkedIdentity(reader.GetString(0), DateTimeOffset.Parse(reader.GetString(1), CultureInfo.InvariantCulture)));

        return links.ToArray();
    }

    public async Task<bool> LinkVerifiedSubjectAsync(Guid userId, string provider, string subject, DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        using var transaction = connection.BeginTransaction();
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = LinkSql;
        command.Parameters.AddWithValue("$userId", userId.ToString("D"));
        command.Parameters.AddWithValue("$provider", provider);
        command.Parameters.AddWithValue("$subject", subject);
        command.Parameters.AddWithValue("$now", now.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture));
        await command.ExecuteNonQueryAsync(cancellationToken);

        command.CommandText = ConfirmLinkSql;
        command.Parameters.RemoveAt("$now");
        var linked = await command.ExecuteScalarAsync(cancellationToken) is not null;
        transaction.Commit();
        return linked;
    }

    public async Task<bool> UnlinkAsync(Guid userId, string provider, bool requireVerifiedEmail, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        using var transaction = connection.BeginTransaction();
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = UnlinkSql;
        command.Parameters.AddWithValue("$userId", userId.ToString("D"));
        command.Parameters.AddWithValue("$provider", provider);
        command.Parameters.AddWithValue("$requireVerifiedEmail", requireVerifiedEmail ? 1 : 0);
        if (await command.ExecuteScalarAsync(cancellationToken) is not null)
        {
            transaction.Commit();
            return true;
        }
        command.CommandText = LinkExistsSql;
        command.Parameters.RemoveAt("$requireVerifiedEmail");
        return await command.ExecuteScalarAsync(cancellationToken) is null;
    }
}
