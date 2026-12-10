namespace Meowv.Api.Identity.Accounts;

internal sealed record UserAccount(Guid Id, string Email, string? DisplayName, DateTimeOffset CreatedAt, string? AvatarPath, long AvatarRevision);
