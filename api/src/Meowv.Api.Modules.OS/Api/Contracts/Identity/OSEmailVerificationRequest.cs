namespace Meowv.Api.Modules.OS.Api.Contracts.Identity;

public sealed record OSEmailVerificationRequest(Guid ChallengeId, string? Code);