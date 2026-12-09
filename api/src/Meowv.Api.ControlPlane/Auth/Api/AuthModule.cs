namespace Meowv.Api.ControlPlane.Auth.Api;

public sealed class AuthModule : IEndpointModule
{
    public string Name => "auth";

    public string Description => "应用授权码管理。";
}