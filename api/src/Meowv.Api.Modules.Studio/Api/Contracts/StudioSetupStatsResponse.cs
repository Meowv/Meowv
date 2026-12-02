namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioSetupStatsResponse(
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
    long Backgrounds,
    long BackgroundBytes,
    int ChallengeRetentionHours,
    long DatabaseBytes = 0);