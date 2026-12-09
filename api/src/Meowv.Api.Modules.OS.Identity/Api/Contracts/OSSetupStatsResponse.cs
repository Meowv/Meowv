namespace Meowv.Api.Modules.OS.Identity.Api.Contracts;

public sealed record OSSetupStatsResponse(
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