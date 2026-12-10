namespace Meowv.Api.Chat.Messages;

internal sealed record ChatReply(string Id, string Nickname, string Content, bool Deleted, bool Unavailable, int Revision);