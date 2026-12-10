namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>可选身份的四态结果；匿名与身份不可用必须区分。</summary>
public enum UserSessionState
{
    /// <summary>请求未携带会话凭据。</summary>
    Anonymous,

    /// <summary>会话有效。</summary>
    Authenticated,

    /// <summary>会话过期、被撤销或与期望账户不一致。</summary>
    InvalidSession,

    /// <summary>身份存储不可用，无法判断；不得据此升级权限。</summary>
    Unavailable
}
