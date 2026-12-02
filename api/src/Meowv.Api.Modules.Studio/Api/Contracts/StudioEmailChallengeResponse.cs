namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioEmailChallengeResponse(Guid ChallengeId, int ExpiresIn, int ResendAfter);