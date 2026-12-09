namespace Meowv.Api.Modules.OS.Domain.Identity;

public sealed record OSUser(Guid Id, string Email, DateTimeOffset CreatedAt, string? AvatarPath, long AvatarRevision);