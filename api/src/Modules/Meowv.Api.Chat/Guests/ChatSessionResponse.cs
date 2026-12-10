namespace Meowv.Api.Chat.Guests;

internal sealed record ChatSessionResponse(ChatGuest Guest, DateTimeOffset ExpiresAt);