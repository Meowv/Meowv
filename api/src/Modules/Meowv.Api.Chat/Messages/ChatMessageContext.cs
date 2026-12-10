namespace Meowv.Api.Chat.Messages;

internal sealed record ChatMessageContext(ChatMessage[] Items, bool HasMoreBefore, bool HasMoreAfter);