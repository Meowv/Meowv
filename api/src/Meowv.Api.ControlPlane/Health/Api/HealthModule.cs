namespace Meowv.Api.ControlPlane.Health.Api;

public sealed class HealthModule : IEndpointModule
{
    public string Name => "health";

    public string Description => "服务存活探针。";
}