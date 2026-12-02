namespace Meowv.Api.Modules.Studio.Infrastructure;

public static class StudioPolicies
{
    public const string SchemeName = "StudioSession";
    public const string User = "StudioUser";
    public const string SessionHashClaim = "studio_session";
    public const string Cookie = "__Secure-studio_session";
    public const string CookiePath = "/api/studio";
}