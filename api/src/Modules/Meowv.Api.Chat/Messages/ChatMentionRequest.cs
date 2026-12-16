namespace Meowv.Api.Chat.Messages;

internal sealed record ChatMentionRequest(string UserId, int Start, int Length);