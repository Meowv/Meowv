namespace Meowv.Api.Chat.Realtime;

internal sealed record ChatAck(string Id, string ClientMessageId, DateTimeOffset CreatedAt, ChatReply? Reply = null, ChatMention[]? Mentions = null);