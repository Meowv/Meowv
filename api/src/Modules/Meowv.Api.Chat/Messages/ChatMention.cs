namespace Meowv.Api.Chat.Messages;

internal sealed record ChatMention(string GuestId, string Nickname, int Start, int Length);