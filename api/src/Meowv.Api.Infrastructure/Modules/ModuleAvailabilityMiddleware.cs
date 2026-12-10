namespace Meowv.Api.Infrastructure.Modules;

public sealed class ModuleAvailabilityMiddleware(RequestDelegate next, ModuleRegistry registry)
{
    public async Task InvokeAsync(HttpContext context)
    {
        var endpoint = context.GetEndpoint();
        var owner = endpoint?.Metadata.GetMetadata<EndpointModuleMetadata>();
        var availability = endpoint?.Metadata.GetMetadata<ModuleEndpointAvailability>();
        if (owner is not null && availability != ModuleEndpointAvailability.Health &&
            registry.Find(owner.Name) is { GetState: not null } module)
        {
            var state = registry.ReadState(module, context.RequestServices);
            if (state == ModuleState.Disabled || (!state.CanServe() && availability == ModuleEndpointAvailability.Ready))
            {
                await ApiProblems.Create(context, StatusCodes.Status503ServiceUnavailable,
                    "module_unavailable", "模块暂不可用。").ExecuteAsync(context);
                return;
            }
        }

        await next(context);
    }
}