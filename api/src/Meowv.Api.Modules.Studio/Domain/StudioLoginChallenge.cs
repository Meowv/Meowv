namespace Meowv.Api.Modules.Studio.Domain;

public sealed record StudioLoginChallenge(
    Guid Id,
    string Email,
    string Purpose,
    Guid? UserId,
    string CodeHash,
    DateTimeOffset CreatedAt,
    DateTimeOffset ExpiresAt);