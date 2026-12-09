namespace Meowv.Api.Modules.OS.Domain.Identity;

public sealed record OSChallengeResult(OSUser User, string? Token, string? RemovedAvatar = null);