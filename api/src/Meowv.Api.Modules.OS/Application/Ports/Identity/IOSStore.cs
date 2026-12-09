
namespace Meowv.Api.Modules.OS.Application.Ports.Identity;

public interface IOSStore
{
    Task<OSUser?> FindUserByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<Guid?> FindSessionUserAsync(string tokenHash, DateTimeOffset now, CancellationToken cancellationToken);
    Task RevokeSessionAsync(string tokenHash, DateTimeOffset now, CancellationToken cancellationToken);
    Task<bool> ReserveChallengeAsync(OSLoginChallenge challenge, CancellationToken cancellationToken);
    Task<bool> FinishDeliveryAsync(OSLoginChallenge challenge, bool sent, CancellationToken cancellationToken);

    Task<OSChallengeResult?> ConsumeChallengeAsync(Guid id, Guid? userId, string hash,
        string? token, string? tokenHash, DateTimeOffset now, DateTimeOffset sessionExpiry, CancellationToken cancellationToken);

    Task<(string? PreviousPath, long Revision)?> SetAvatarAsync(Guid userId, string? path, CancellationToken cancellationToken);
    Task<OSPreferences?> GetPreferencesAsync(Guid userId, CancellationToken cancellationToken);

    Task<(bool Saved, OSPreferences? Current)> PutPreferencesAsync(
        OSPreferences document, long expectedRevision, CancellationToken cancellationToken);

    Task<OSLayout?> GetLayoutAsync(Guid userId, CancellationToken cancellationToken);
    Task<OSLayoutPutResult> PutLayoutAsync(Guid userId, string json, long expectedRevision, DateTimeOffset now, CancellationToken cancellationToken);
    Task<OSSetupStatsResponse> GetStatsAsync(DateTimeOffset now, CancellationToken cancellationToken);
}