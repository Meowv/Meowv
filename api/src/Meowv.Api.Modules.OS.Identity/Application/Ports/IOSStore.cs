
namespace Meowv.Api.Modules.OS.Identity.Application.Ports;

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
    Task<OSSetupStatsResponse> GetStatsAsync(DateTimeOffset now, CancellationToken cancellationToken);
}