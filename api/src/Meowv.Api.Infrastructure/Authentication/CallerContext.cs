namespace Meowv.Api.Infrastructure.Authentication;

public sealed record CallerContext(string? DeviceId, int AccessCodeVersion, string Ip, string? SessionHash = null, string? UserId = null)
{
    public static CallerContext Empty(string ip = "unknown")
    {
        return new CallerContext(null, 0, ip);
    }
}