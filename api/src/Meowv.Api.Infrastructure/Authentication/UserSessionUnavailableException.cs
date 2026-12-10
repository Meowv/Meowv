namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>身份存储不可用。认证失败原因携带该异常时按 <see cref="UserSessionState.Unavailable"/> 处理。</summary>
public sealed class UserSessionUnavailableException() : Exception("身份存储暂不可用。");
