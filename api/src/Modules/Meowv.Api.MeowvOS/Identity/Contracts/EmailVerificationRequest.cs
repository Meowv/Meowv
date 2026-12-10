namespace Meowv.Api.MeowvOS.Identity.Contracts;

internal sealed record EmailVerificationRequest(Guid ChallengeId, string? Code);