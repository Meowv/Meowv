namespace Meowv.Api.Host.System.Health;

internal sealed record ReadinessResponse(string Status, ModuleHealth[] Modules);