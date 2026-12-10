namespace Meowv.Api.Identity.Administration.Contracts;

internal sealed record IdentityUserSummary(
    Guid Id,
    string Email,
    string? DisplayName,
    DateTimeOffset CreatedAt,
    long AvatarRevision,
    bool HasCustomAvatar);
