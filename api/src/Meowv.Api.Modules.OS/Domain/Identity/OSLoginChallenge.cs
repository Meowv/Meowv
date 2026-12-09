namespace Meowv.Api.Modules.OS.Domain.Identity;

public sealed record OSLoginChallenge(
    Guid Id,
    string Email,
    string Purpose,
    Guid? UserId,
    string CodeHash,
    DateTimeOffset CreatedAt,
    DateTimeOffset ExpiresAt);