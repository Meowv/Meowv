namespace Meowv.Api.Infrastructure.Modules;

public sealed class ModuleEndpointAvailability
{
    private ModuleEndpointAvailability()
    {
    }

    public static ModuleEndpointAvailability Health { get; } = new();
    public static ModuleEndpointAvailability Ready { get; } = new();
}