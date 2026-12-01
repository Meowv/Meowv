namespace Meowv.Api.Platform.Infrastructure;

public sealed class ApiPaths(IHostEnvironment environment)
{
    public string Root { get; } = environment.ContentRootPath;

    public string Resolve(string path)
    {
        return Path.GetFullPath(path, Root);
    }
}