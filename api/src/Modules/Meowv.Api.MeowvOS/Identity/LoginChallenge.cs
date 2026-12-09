namespace Meowv.Api.MeowvOS.Identity;

internal sealed record LoginChallenge(
    Guid Id,
    string Email,
    string Purpose,
    Guid? UserId,
    string CodeHash,
    DateTimeOffset CreatedAt,
    DateTimeOffset ExpiresAt);