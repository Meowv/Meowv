namespace Meowv.Api.Modules.Studio.Configuration;

public sealed class StudioOAuthOptions
{
    public StudioOAuthProviderOptions GitHub { get; set; } = new();
    public StudioOAuthProviderOptions Google { get; set; } = new();
}
