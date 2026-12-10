namespace Meowv.Api.Infrastructure.Modules;

public sealed record EndpointDescriptor(string Path, string Description, string[] Methods, string Authorization);