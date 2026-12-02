namespace Meowv.Api.Modules.Studio.Domain;

public sealed record StudioUser(Guid Id, string Email, DateTimeOffset CreatedAt, string? AvatarPath, long AvatarRevision);