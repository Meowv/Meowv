namespace Meowv.Api.MeowvOS.Identity;

internal sealed record ChallengeResult(UserAccount User, string? Token, string? RemovedAvatar = null);