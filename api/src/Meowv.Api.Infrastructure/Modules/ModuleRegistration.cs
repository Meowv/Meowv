namespace Meowv.Api.Infrastructure.Modules;

public sealed record ModuleRegistration(
    string Name,
    string Description,
    Func<IServiceProvider, ModuleState>? GetState = null,
    Action<IApplicationBuilder>? ConfigurePipeline = null);