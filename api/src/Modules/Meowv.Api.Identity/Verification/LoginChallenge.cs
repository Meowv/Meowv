namespace Meowv.Api.Identity.Verification;

internal sealed record LoginChallenge(
    Guid Id,
    string Email,
    string Purpose,
    Guid? UserId,
    string CodeHash,
    DateTimeOffset CreatedAt,
    DateTimeOffset ExpiresAt);

internal sealed record ChallengeResult(UserAccount User, string? Token, string? RemovedAvatar = null);
