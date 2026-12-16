namespace Meowv.Api.Chat.Messages;

internal sealed record ChatMessage(string Id, string ClientMessageId, string UserId, string Nickname, long AvatarRevision, string Content, DateTimeOffset CreatedAt, bool Deleted, int Revision, ChatReply? Reply = null, ChatMention[]? Mentions = null);