namespace Meowv.Api.MeowvOS.Identity;

internal sealed record UserAccount(Guid Id, string Email, DateTimeOffset CreatedAt, string? AvatarPath, long AvatarRevision);