namespace Meowv.Api.Identity.Accounts;

internal interface IIdentityStore
{
    Task<UserAccount?> FindUserByIdAsync(Guid id, CancellationToken cancellationToken);

    Task<Guid?> FindSessionUserAsync(string tokenHash, DateTimeOffset now, CancellationToken cancellationToken);

    Task<bool> IsSessionActiveAsync(Guid userId, string tokenHash, DateTimeOffset now, CancellationToken cancellationToken);

    Task RevokeSessionAsync(string tokenHash, DateTimeOffset now, CancellationToken cancellationToken);

    Task<int> RevokeAllSessionsAsync(Guid userId, DateTimeOffset now, CancellationToken cancellationToken);

    Task<bool> ReserveChallengeAsync(LoginChallenge challenge, CancellationToken cancellationToken);

    Task<bool> FinishDeliveryAsync(LoginChallenge challenge, bool sent, CancellationToken cancellationToken);

    Task<ChallengeResult?> ConsumeChallengeAsync(Guid id, Guid? userId, string hash,
        string? token, string? tokenHash, DateTimeOffset now, DateTimeOffset sessionExpiry, CancellationToken cancellationToken);

    Task<(string? PreviousPath, long Revision)?> SetAvatarAsync(Guid userId, string? path, CancellationToken cancellationToken);
}
