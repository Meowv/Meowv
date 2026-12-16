namespace Meowv.Api.Chat.Messages;

internal sealed record ChatMention(string UserId, string Nickname, int Start, int Length);