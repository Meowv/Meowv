namespace Meowv.Api.Chat.Messages;

internal sealed record ChatMentionRequest(string GuestId, int Start, int Length);