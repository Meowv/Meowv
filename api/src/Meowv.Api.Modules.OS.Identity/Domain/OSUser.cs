namespace Meowv.Api.Modules.OS.Identity.Domain;

public sealed record OSUser(Guid Id, string Email, DateTimeOffset CreatedAt, string? AvatarPath, long AvatarRevision);