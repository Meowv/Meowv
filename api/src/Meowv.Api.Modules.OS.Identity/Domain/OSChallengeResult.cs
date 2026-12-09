namespace Meowv.Api.Modules.OS.Identity.Domain;

public sealed record OSChallengeResult(OSUser User, string? Token, string? RemovedAvatar = null);