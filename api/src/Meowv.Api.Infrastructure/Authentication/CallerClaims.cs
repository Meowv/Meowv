namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>访客身份声明名称；由 Chat 访客方案写入，平台用户身份不得使用。</summary>
public static class CallerClaims
{
    public const string GuestSessionHash = "chat_hash";
}
