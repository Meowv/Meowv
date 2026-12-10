namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>一次请求的可选身份解析结果。</summary>
public sealed record UserSession(UserSessionState State, UserIdentity? Identity = null)
{
    public static UserSession Anonymous { get; } = new(UserSessionState.Anonymous);
    public static UserSession Invalid { get; } = new(UserSessionState.InvalidSession);
    public static UserSession Unavailable { get; } = new(UserSessionState.Unavailable);

    public bool IsAuthenticated => State == UserSessionState.Authenticated && Identity is not null;
    public Guid? UserId => Identity?.UserId;
    public string? SessionHash => Identity?.SessionHash;
}
