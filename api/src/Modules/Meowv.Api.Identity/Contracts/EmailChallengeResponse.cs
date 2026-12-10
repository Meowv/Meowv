namespace Meowv.Api.Identity.Contracts;

internal sealed record EmailChallengeResponse(Guid ChallengeId, int ExpiresIn, int ResendAfter);
