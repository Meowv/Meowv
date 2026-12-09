namespace Meowv.Api.Modules.OS.Identity.Api.Contracts;

public sealed record OSEmailChallengeResponse(Guid ChallengeId, int ExpiresIn, int ResendAfter);