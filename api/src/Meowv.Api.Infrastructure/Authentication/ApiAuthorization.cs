namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>平台管理凭据的唯一方案与策略；业务授权一律走用户身份或模块自有策略。</summary>
public static class ApiAuthorization
{
    public const string ManagementScheme = "ApiManagement";
    public const string ManagementPolicy = "ApiManagement";
    public const string CorsPolicy = "api";
}