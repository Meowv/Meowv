namespace Meowv.Api.Identity.Administration.Contracts;

internal sealed record IdentityStatsResponse(
    long Users,
    long CustomAvatars,
    long Sessions,
    long ActiveSessions,
    long ExpiredSessions,
    long RevokedSessions,
    long CodesSent,
    long CodesFailed,
    long CodesPending,
    long CodesConsumed,
    long CodesExpired,
    int ChallengeRetentionHours,
    long DatabaseBytes = 0);
