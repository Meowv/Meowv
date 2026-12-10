using System.Security.Cryptography;
using System.Text;

namespace Meowv.Api.Chat.Guests;

internal sealed class ChatSessionService(GuestStore guests)
{
    internal static string Hash(string token)
    {
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    }

    internal ChatSession? ByToken(string? token)
    {
        return token is { Length: 64 } ? guests.FindSession(Hash(token)) : null;
    }

    internal ChatSession? ByHash(string? hash)
    {
        return hash is null ? null : guests.FindSession(hash);
    }

    internal ChatSession Require(CallerContext caller)
    {
        var session = ByHash(caller.GuestSessionHash);
        return session is not { Active: true } ? throw new ChatException("session_expired", "会话已失效，请重新加入。", 401) : session;
    }

    internal (ChatSession Session, string Token) Create(string nickname)
    {
        var token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        var session = guests.CreateSession(Hash(token), nickname);
        return (session, token);
    }

    internal ChatSession? Rename(ChatSession session, string nickname)
    {
        return guests.RenameSession(session.TokenHash, nickname);
    }

    internal void Logout(string? token, ChatPresenceService presence)
    {
        var session = ByToken(token);
        if (session is null) return;
        guests.Revoke(session.TokenHash);
        presence.Disconnect(session.Guest.Id);
    }
}