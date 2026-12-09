namespace Meowv.Api.Infrastructure.Modules;

public enum ModuleState
{
    Disabled,
    Initializing,
    Ready,
    Degraded,
    Faulted,
    Stopping
}