namespace Meowv.Api.Chat.Presence;

internal sealed record ChatStatus(int OnlineUsers, DateTimeOffset ServerTime, bool MessageCleanupEnabled, int RetentionDays, int MaxMessageChars, int MaxMessageBytes);