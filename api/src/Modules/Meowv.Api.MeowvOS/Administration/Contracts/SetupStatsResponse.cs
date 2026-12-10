namespace Meowv.Api.MeowvOS.Administration.Contracts;

internal sealed record SetupStatsResponse(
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
    long Layouts,
    long LayoutItems,
    long Preferences,
    int ChallengeRetentionHours,
    long DatabaseBytes = 0);