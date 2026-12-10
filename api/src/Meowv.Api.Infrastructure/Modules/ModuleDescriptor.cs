namespace Meowv.Api.Infrastructure.Modules;

public sealed record ModuleDescriptor(string Name, string Description, EndpointDescriptor[] Endpoints, string Status);