namespace Meowv.Api.Chat.Realtime;

internal sealed record ChatDeleted(string Id, DateTimeOffset DeletedAt, bool Permanent, int Revision);