namespace Meowv.Api.Modules.OS.Identity.Application.Ports;

public interface IOSUserAssetStore
{
    Task<string> SaveAsync(Guid userId, string fileName, ReadOnlyMemory<byte> content, CancellationToken cancellationToken);

    Task DeleteAsync(string relativePath, CancellationToken cancellationToken);

    string? Resolve(string relativePath);
}