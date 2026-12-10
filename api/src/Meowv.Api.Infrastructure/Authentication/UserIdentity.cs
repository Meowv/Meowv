namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>经过验证的平台用户身份；仅由成功的 <see cref="UserAuthorization.Scheme" /> 解析产生。</summary>
public sealed record UserIdentity(Guid UserId, string SessionHash);