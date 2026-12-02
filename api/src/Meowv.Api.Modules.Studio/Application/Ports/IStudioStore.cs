namespace Meowv.Api.Modules.Studio.Application.Ports;

public interface IStudioStore
{
    Task<StudioUser?> FindUserByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<Guid?> FindSessionUserAsync(string tokenHash, DateTimeOffset now, CancellationToken cancellationToken);
    Task RevokeSessionAsync(string tokenHash, DateTimeOffset now, CancellationToken cancellationToken);
    Task<bool> ReserveChallengeAsync(StudioLoginChallenge challenge, CancellationToken cancellationToken);
    Task<bool> FinishDeliveryAsync(StudioLoginChallenge challenge, bool sent, CancellationToken cancellationToken);

    Task<StudioChallengeResult?> ConsumeChallengeAsync(Guid id, Guid? userId, string hash,
        string? token, string? tokenHash, DateTimeOffset now, DateTimeOffset sessionExpiry, CancellationToken cancellationToken);

    Task<(string? PreviousPath, long Revision)?> SetAvatarAsync(Guid userId, string? path, CancellationToken cancellationToken);
    Task<StudioPreferences?> GetPreferencesAsync(Guid userId, CancellationToken cancellationToken);

    Task<(bool Saved, StudioPreferences? Current)> PutPreferencesAsync(
        StudioPreferences document, long expectedRevision, CancellationToken cancellationToken);

    Task<StudioLayout?> GetLayoutAsync(Guid userId, CancellationToken cancellationToken);
    Task<StudioLayoutPutResult> PutLayoutAsync(Guid userId, string json, long expectedRevision, DateTimeOffset now, CancellationToken cancellationToken);
    Task<StudioSetupStatsResponse> GetStatsAsync(DateTimeOffset now, CancellationToken cancellationToken);
}