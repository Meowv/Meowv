namespace Meowv.Api.MeowvOS.Identity.Contracts;

internal sealed record EmailChallengeResponse(Guid ChallengeId, int ExpiresIn, int ResendAfter);