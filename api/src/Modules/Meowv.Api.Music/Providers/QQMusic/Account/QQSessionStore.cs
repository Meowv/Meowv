using System.Security.Cryptography;
using System.Text.Json;

namespace Meowv.Api.Music.Providers.QQMusic.Account;

internal sealed class QQSessionStore(SqliteConnectionFactory database, MusicOptions options, IUserDirectory directory)
{
    private readonly Lock _gate = new();
    private bool _initialized;

    public bool Configured => options.Providers.QQMusicMemberEnabled && ConfigurationIssue is null;

    public string? ConfigurationIssue => options.Providers.QQMusicSessionKey switch
    {
        null or "" => "session_key_missing",
        { Length: 44 } key when IsKey(key) => null,
        _ => "session_key_invalid"
    };

    private static bool IsKey(string key)
    {
        Span<byte> decoded = stackalloc byte[32];
        var valid = Convert.TryFromBase64String(key, decoded, out var size) && size == 32;
        CryptographicOperations.ZeroMemory(decoded);
        return valid;
    }

    internal void Initialize()
    {
        lock (_gate)
        {
            if (_initialized) return;
            QqMembershipMigration.Apply(database);
            _initialized = true;
        }
    }

    public QQAccountClient.Credential? Load()
    {
        Initialize();
        using var connection = database.OpenConnection();
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT sealed_credential FROM music_qq_session WHERE id = 1;";
        if (command.ExecuteScalar() is not byte[] envelope) return null;
        if (envelope.Length is < 30 or > 8192 || envelope[0] != 1) throw new CryptographicException();
        var plaintext = new byte[envelope.Length - 29];
        try
        {
            using var cipher = Cipher();
            cipher.Decrypt(envelope.AsSpan(1, 12), envelope.AsSpan(29), envelope.AsSpan(13, 16), plaintext, "meowv/music/qq-session/v1"u8);
            return JsonSerializer.Deserialize(plaintext, QQJsonContext.Default.Credential) ?? throw new CryptographicException();
        }
        finally
        {
            CryptographicOperations.ZeroMemory(plaintext);
        }
    }

    public void Save(QQAccountClient.Credential credential)
    {
        Initialize();
        var plaintext = JsonSerializer.SerializeToUtf8Bytes(credential, QQJsonContext.Default.Credential);
        var envelope = new byte[29 + plaintext.Length];
        envelope[0] = 1;
        RandomNumberGenerator.Fill(envelope.AsSpan(1, 12));
        try
        {
            using var cipher = Cipher();
            cipher.Encrypt(envelope.AsSpan(1, 12), plaintext, envelope.AsSpan(29), envelope.AsSpan(13, 16), "meowv/music/qq-session/v1"u8);
            using var connection = database.OpenConnection();
            using var command = connection.CreateCommand();
            command.CommandText = """
                                  INSERT INTO music_qq_session(id, sealed_credential) VALUES (1, $value)
                                  ON CONFLICT(id) DO UPDATE SET sealed_credential = excluded.sealed_credential;
                                  """;
            command.Parameters.AddWithValue("$value", envelope);
            command.ExecuteNonQuery();
        }
        finally
        {
            CryptographicOperations.ZeroMemory(plaintext);
        }
    }

    public void Clear()
    {
        Initialize();
        using var connection = database.OpenConnection();
        using var command = connection.CreateCommand();
        command.CommandText = "DELETE FROM music_qq_session WHERE id = 1;";
        command.ExecuteNonQuery();
    }

    public string[] Users()
    {
        Initialize();
        using var connection = database.OpenConnection();
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT user_id FROM music_qq_users ORDER BY user_id;";
        using var reader = command.ExecuteReader();
        var result = new List<string>();
        while (reader.Read()) result.Add(reader.GetString(0));
        return [.. result];
    }

    public bool Allowed(string? id)
    {
        if (id is null || !Guid.TryParse(id, out var user)) return false;
        Initialize();
        using var connection = database.OpenConnection();
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT 1 FROM music_qq_users WHERE user_id = $id;";
        command.Parameters.AddWithValue("$id", user.ToString("D"));
        return command.ExecuteScalar() is long;
    }

    /// <summary>授权目标必须是已存在的平台账户；重复授予或撤销保持幂等。</summary>
    public async Task<MusicGrantOutcome> SetUserAsync(Guid user, bool enabled, CancellationToken cancellationToken)
    {
        if (!await directory.ExistsAsync(user, cancellationToken)) return MusicGrantOutcome.UserNotFound;
        Initialize();
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        command.Parameters.AddWithValue("$id", user.ToString("D"));
        command.CommandText = enabled
            ? "INSERT OR IGNORE INTO music_qq_users(user_id) VALUES($id);"
            : "DELETE FROM music_qq_users WHERE user_id = $id;";
        var changed = command.ExecuteNonQuery() > 0;
        return enabled
            ? changed ? MusicGrantOutcome.Granted : MusicGrantOutcome.AlreadyGranted
            : changed
                ? MusicGrantOutcome.Revoked
                : MusicGrantOutcome.NotGranted;
    }

    private AesGcm Cipher()
    {
        Span<byte> decoded = stackalloc byte[32];
        try
        {
            if (!Convert.TryFromBase64String(options.Providers.QQMusicSessionKey, decoded, out var length) || length != 32)
                throw new CryptographicException();
            return new AesGcm(decoded, 16);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(decoded);
        }
    }
}