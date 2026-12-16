namespace Meowv.Api.Infrastructure.Authentication;

public static class CallerContextExtensions
{
    public static CallerContext ToCallerContext(this HttpContext context)
    {
        var identity = UserClaims.Identity(context.User);
        return new CallerContext(context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            identity?.UserId, identity?.SessionHash);
    }
}