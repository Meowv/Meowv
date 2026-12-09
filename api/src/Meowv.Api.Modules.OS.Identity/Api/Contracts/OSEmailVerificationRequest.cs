namespace Meowv.Api.Modules.OS.Identity.Api.Contracts;

public sealed record OSEmailVerificationRequest(Guid ChallengeId, string? Code);