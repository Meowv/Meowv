using System.Globalization;
using System.Text.Json;

namespace Meowv.Api.Modules.Studio.Infrastructure;

internal sealed class StudioGitHubOAuthProvider(IHttpClientFactory factory, StudioOAuthOptions options) : IStudioOAuthProvider
{
    private StudioOAuthProviderOptions Settings => options.GitHub;
    public string Name => "github";
    public bool Enabled => Settings.IsConfigured;

    public string Authorize(string callback, string state, string challenge) => StudioOAuthHttp.Query(
        "https://github.com/login/oauth/authorize",
        ("client_id", Settings.ClientId), ("redirect_uri", callback), ("state", state),
        ("scope", "user:email"), ("code_challenge", challenge), ("code_challenge_method", "S256"));

    public async Task<StudioOAuthIdentity> ExchangeAsync(string callback, string code, string verifier, CancellationToken cancellationToken)
    {
        using var client = factory.CreateClient(StudioOAuthHttp.ClientName);
        using var token = await StudioOAuthHttp.PostAsync(client, "https://github.com/login/oauth/access_token",
            new Dictionary<string, string>
            {
                ["client_id"] = Settings.ClientId, ["client_secret"] = Settings.ClientSecret,
                ["code"] = code, ["redirect_uri"] = callback, ["code_verifier"] = verifier
            }, cancellationToken);
        var access = StudioOAuthHttp.Required(token.RootElement, "access_token");
        using var user = await StudioOAuthHttp.GetAsync(client, "https://api.github.com/user", access, cancellationToken);
        var subject = user.RootElement.GetProperty("id").GetInt64().ToString(CultureInfo.InvariantCulture);
        using var emails = await StudioOAuthHttp.GetAsync(client, "https://api.github.com/user/emails", access, cancellationToken);
        var email = emails.RootElement.EnumerateArray()
            .Where(item => StudioOAuthHttp.IsTrue(item, "verified"))
            .OrderByDescending(item => StudioOAuthHttp.IsTrue(item, "primary"))
            .Select(item => StudioOAuthHttp.Required(item, "email"))
            .FirstOrDefault();
        return new StudioOAuthIdentity(subject, email);
    }
}
