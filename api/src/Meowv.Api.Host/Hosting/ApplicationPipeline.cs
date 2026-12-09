namespace Meowv.Api.Host.Hosting;

internal static class ApplicationPipeline
{
    internal static void UseMeowvPipeline(this WebApplication app)
    {
        app.UseMiddleware<RequestIdMiddleware>();
        app.UseExceptionHandler(errorApp => errorApp.Run(ApiExceptionHandler.HandleAsync));
        app.UseStatusCodePages(status =>
        {
            var context = status.HttpContext;
            return context.Request.Path.StartsWithSegments("/api/v1")
                ? ApiProblems.WriteStatusAsync(context)
                : Task.CompletedTask;
        });
        app.UseForwardedHeaders();
        app.UseRouting();
        app.UseCors();
        app.UseRateLimiter();
        app.UseMiddleware<ModuleAvailabilityMiddleware>();

        foreach (var module in app.Services.GetRequiredService<ModuleRegistry>().Modules)
        {
            if (module.ConfigurePipeline is not { } configure) continue;
            app.UseWhen(context => context.GetEndpoint()?.Metadata.GetMetadata<EndpointModuleMetadata>()?.Name == module.Name, configure);
        }

        app.UseAuthentication();
        app.UseAuthorization();
    }
}