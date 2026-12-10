using Meowv.Api.Identity.Accounts;
using Meowv.Api.Identity.Persistence;
using Meowv.Api.Identity.Verification;
using Meowv.Api.Infrastructure.Database;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Meowv.Api.UnitTests;

public sealed class IdentityStoreTests : IDisposable
{
    private static readonly DateTimeOffset Now = new(2026, 12, 10, 10, 0, 0, TimeSpan.Zero);
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "meowv-identity-" + Guid.NewGuid().ToString("N"));
    private readonly IdentityStore _store;

    public IdentityStoreTests()
    {
        Directory.CreateDirectory(_directory);
        var factory = new SqliteConnectionFactory($"Data Source={Path.Combine(_directory, "identity.db")};Pooling=False");
        _store = new IdentityStore(new IdentityDatabase(factory, NullLogger<IdentityDatabase>.Instance));
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        try
        {
            Directory.Delete(_directory, true);
        }
        catch (IOException)
        {
        }
    }

    private static LoginChallenge Challenge(string email, string hash, DateTimeOffset now, Guid? userId = null)
    {
        return new LoginChallenge(Guid.CreateVersion7(), email, userId is null ? "login" : "delete", userId, hash,
            now, now.AddMinutes(5));
    }

    private async Task<(UserAccount User, string Token)> SignInAsync(string email = "user@example.com")
    {
        var challenge = Challenge(email, "HASH", Now);
        Assert.True(await _store.ReserveChallengeAsync(challenge, CancellationToken.None));
        Assert.True(await _store.FinishDeliveryAsync(challenge, true, CancellationToken.None));

        var token = Convert.ToHexString(Guid.NewGuid().ToByteArray()).PadRight(64, 'A')[..64];
        var result = await _store.ConsumeChallengeAsync(challenge.Id, null, "HASH", token, CodeSecrets.SessionHash(token),
            Now, Now.AddDays(30), CancellationToken.None);
        Assert.NotNull(result);
        return (result!.User, token);
    }

    [Fact]
    public async Task ResendIsThrottledWithinCooldown()
    {
        var first = Challenge("user@example.com", "A", Now);
        Assert.True(await _store.ReserveChallengeAsync(first, CancellationToken.None));

        var second = Challenge("user@example.com", "B", Now.AddSeconds(30));
        Assert.False(await _store.ReserveChallengeAsync(second, CancellationToken.None));

        var third = Challenge("user@example.com", "C", Now.AddSeconds(61));
        Assert.True(await _store.ReserveChallengeAsync(third, CancellationToken.None));
    }

    [Fact]
    public async Task WrongCodeIsCountedAndLocksChallenge()
    {
        var challenge = Challenge("user@example.com", "RIGHT", Now);
        Assert.True(await _store.ReserveChallengeAsync(challenge, CancellationToken.None));
        Assert.True(await _store.FinishDeliveryAsync(challenge, true, CancellationToken.None));

        for (var attempt = 0; attempt < 5; attempt++)
            Assert.Null(await _store.ConsumeChallengeAsync(challenge.Id, null, "WRONG", null, null, Now,
                Now.AddDays(30), CancellationToken.None));

        // 错误次数达到上限后，即使验证码正确也不再通过。
        Assert.Null(await _store.ConsumeChallengeAsync(challenge.Id, null, "RIGHT", null, null, Now,
            Now.AddDays(30), CancellationToken.None));
    }

    [Fact]
    public async Task ChallengeCanBeConsumedOnlyOnce()
    {
        var (user, _) = await SignInAsync();
        Assert.Equal("user@example.com", user.Email);

        using var connection = new SqliteConnection($"Data Source={Path.Combine(_directory, "identity.db")};Pooling=False");
        connection.Open();
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT COUNT(*) FROM identity_login_challenges WHERE consumed_at IS NOT NULL;";
        Assert.Equal(1L, command.ExecuteScalar());
    }

    [Fact]
    public async Task RevokedSessionStopsAuthenticating()
    {
        var (user, token) = await SignInAsync();
        var hash = CodeSecrets.SessionHash(token);
        Assert.Equal(user.Id, await _store.FindSessionUserAsync(hash, Now, CancellationToken.None));

        await _store.RevokeSessionAsync(hash, Now, CancellationToken.None);
        Assert.Null(await _store.FindSessionUserAsync(hash, Now, CancellationToken.None));
        Assert.False(await _store.IsSessionActiveAsync(user.Id, hash, Now, CancellationToken.None));
    }

    [Fact]
    public async Task ExpiredSessionIsNotAccepted()
    {
        var (_, token) = await SignInAsync();
        var hash = CodeSecrets.SessionHash(token);
        Assert.Null(await _store.FindSessionUserAsync(hash, Now.AddDays(31), CancellationToken.None));
    }

    [Fact]
    public async Task PurgeRemovesOnlyFinishedSessions()
    {
        var (user, token) = await SignInAsync();
        var active = CodeSecrets.SessionHash(token);

        using (var connection = new SqliteConnection($"Data Source={Path.Combine(_directory, "identity.db")};Pooling=False"))
        {
            connection.Open();
            using var command = connection.CreateCommand();
            command.CommandText = """
                                  INSERT INTO identity_sessions(token_hash,user_id,created_at,expires_at,revoked_at)
                                  VALUES($hash,$user,$created,$expires,$revoked);
                                  """;
            command.Parameters.AddWithValue("$hash", "STALE");
            command.Parameters.AddWithValue("$user", user.Id.ToString("D"));
            command.Parameters.AddWithValue("$created", Now.AddDays(-40).ToString("O"));
            command.Parameters.AddWithValue("$expires", Now.AddDays(-39).ToString("O"));
            command.Parameters.AddWithValue("$revoked", Now.AddDays(-30).ToString("O"));
            command.ExecuteNonQuery();
        }

        var removed = await _store.PurgeAsync(Now, CancellationToken.None);
        Assert.Equal(1, removed);
        Assert.True(await _store.IsSessionActiveAsync(user.Id, active, Now, CancellationToken.None));
    }

    [Fact]
    public async Task AvatarRevisionIncreasesAndTracksPreviousPath()
    {
        var (user, _) = await SignInAsync();

        var first = await _store.SetAvatarAsync(user.Id, "a/1.png", CancellationToken.None);
        Assert.NotNull(first);
        Assert.Null(first!.Value.PreviousPath);
        Assert.Equal(1L, first.Value.Revision);

        var second = await _store.SetAvatarAsync(user.Id, "a/2.png", CancellationToken.None);
        Assert.Equal("a/1.png", second!.Value.PreviousPath);
        Assert.Equal(2L, second.Value.Revision);

        var cleared = await _store.SetAvatarAsync(user.Id, null, CancellationToken.None);
        Assert.Equal("a/2.png", cleared!.Value.PreviousPath);
        Assert.Null((await _store.FindUserByIdAsync(user.Id, CancellationToken.None))!.AvatarPath);
    }

    [Fact]
    public async Task MissingUserHasNoAvatarRevision()
    {
        Assert.Null(await _store.SetAvatarAsync(Guid.CreateVersion7(), "a/1.png", CancellationToken.None));
    }
}
