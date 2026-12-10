namespace Meowv.Api.Identity.Contracts;

internal sealed record EmailVerificationRequest(Guid ChallengeId, string? Code);
