namespace Meowv.Api.Modules.Studio.Infrastructure;

internal sealed class StudioGoogleOAuthProvider(IHttpClientFactory factory, StudioOAuthOptions options) : IStudioOAuthProvider
{
    private StudioOAuthProviderOptions Settings => options.Google;
    public string Name => "google";
    public bool Enabled => Settings.IsConfigured;

    public string Authorize(string callback, string state, string challenge) => StudioOAuthHttp.Query(
        "https://accounts.google.com/o/oauth2/v2/auth",
        ("client_id", Settings.ClientId), ("redirect_uri", callback), ("state", state),
        ("response_type", "code"), ("scope", "openid email"),
        ("code_challenge", challenge), ("code_challenge_method", "S256"), ("prompt", "select_account"));

    public async Task<StudioOAuthIdentity> ExchangeAsync(string callback, string code, string verifier, CancellationToken cancellationToken)
    {
        using var client = factory.CreateClient(StudioOAuthHttp.ClientName);
        using var token = await StudioOAuthHttp.PostAsync(client, "https://oauth2.googleapis.com/token",
            new Dictionary<string, string>
            {
                ["client_id"] = Settings.ClientId, ["client_secret"] = Settings.ClientSecret,
                ["code"] = code, ["redirect_uri"] = callback, ["code_verifier"] = verifier, ["grant_type"] = "authorization_code"
            }, cancellationToken);
        var access = StudioOAuthHttp.Required(token.RootElement, "access_token");
        using var user = await StudioOAuthHttp.GetAsync(client, "https://openidconnect.googleapis.com/v1/userinfo", access, cancellationToken);
        var profile = user.RootElement;
        return new StudioOAuthIdentity(StudioOAuthHttp.Required(profile, "sub"),
            StudioOAuthHttp.IsTrue(profile, "email_verified") ? StudioOAuthHttp.Required(profile, "email") : null);
    }
}
