namespace Meowv.Api.MeowvOS.Identity;

internal static class Policies
{
    public const string SchemeName = ApiAuthorization.OSSessionScheme;
    public const string User = "UserAccount";
    public const string SessionHashClaim = "meowvos_session";
    public const string Cookie = "__Secure-meowvos_session";
    public const string CookiePath = "/api";
}