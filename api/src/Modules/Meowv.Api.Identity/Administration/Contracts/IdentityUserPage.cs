namespace Meowv.Api.Identity.Administration.Contracts;

internal sealed record IdentityUserPage(IdentityUserSummary[] Items, string? NextCursor);
