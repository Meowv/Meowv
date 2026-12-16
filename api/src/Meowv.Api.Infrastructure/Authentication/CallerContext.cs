namespace Meowv.Api.Infrastructure.Authentication;

public sealed record CallerContext(string Ip, Guid? UserId = null, string? UserSessionHash = null)
{
    public bool IsUser => UserId is not null;

    public static CallerContext Empty(string ip = "unknown")
    {
        return new CallerContext(ip);
    }
}