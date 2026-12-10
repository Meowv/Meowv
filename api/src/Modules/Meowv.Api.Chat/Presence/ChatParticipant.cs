namespace Meowv.Api.Chat.Presence;

internal sealed record ChatParticipant(string Id, string Nickname, string AvatarSeed, bool Online);