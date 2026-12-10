namespace Meowv.Api.Chat.Messages;

internal sealed record ChatMessagePage(ChatMessage[] Items, bool HasMore, string? NextCursor);