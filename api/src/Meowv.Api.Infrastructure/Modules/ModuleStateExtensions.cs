namespace Meowv.Api.Infrastructure.Modules;

public static class ModuleStateExtensions
{
    public static bool CanServe(this ModuleState state)
    {
        return state is ModuleState.Ready or ModuleState.Degraded;
    }

    public static string ToStatus(this ModuleState state)
    {
        return state switch
        {
            ModuleState.Disabled => "disabled",
            ModuleState.Initializing => "initializing",
            ModuleState.Ready => "ready",
            ModuleState.Degraded => "degraded",
            ModuleState.Faulted => "faulted",
            ModuleState.Stopping => "stopping",
            _ => throw new ArgumentOutOfRangeException(nameof(state))
        };
    }
}