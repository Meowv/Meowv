namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioEmailVerificationRequest(Guid ChallengeId, string? Code);