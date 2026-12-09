namespace Meowv.Api.Modules.OS.Shared.Infrastructure;

public static class OSPolicies
{
    public const string SchemeName = "OSSession";
    public const string User = "OSUser";
    public const string SessionHashClaim = "meowvos_session";
    public const string Cookie = "__Secure-meowvos_session";
    public const string CookiePath = "/api";
}