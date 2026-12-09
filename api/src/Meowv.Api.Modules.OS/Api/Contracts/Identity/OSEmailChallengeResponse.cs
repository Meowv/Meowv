namespace Meowv.Api.Modules.OS.Api.Contracts.Identity;

public sealed record OSEmailChallengeResponse(Guid ChallengeId, int ExpiresIn, int ResendAfter);