namespace Meowv.Api.Modules.Studio.Domain;

public sealed record StudioChallengeResult(StudioUser User, string? Token, string? RemovedAvatar = null);