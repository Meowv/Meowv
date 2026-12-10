namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>
///     一次请求的调用者上下文。用户、访客与通用授权码身份分开表达，避免同一
///     <c>NameIdentifier</c> 被当作不同主体的 ID。
/// </summary>
public sealed record CallerContext(
    string Ip,
    Guid? UserId = null,
    string? UserSessionHash = null,
    string? GuestId = null,
    string? GuestSessionHash = null,
    int? AccessCodeVersion = null)
{
    public bool IsUser => UserId is not null;
    public bool IsGuest => GuestId is not null;

    public static CallerContext Empty(string ip = "unknown")
    {
        return new CallerContext(ip);
    }
}