namespace Meowv.Api.Identity.Accounts;

internal interface IUserAssetStore
{
    Task<string> SaveAsync(Guid userId, string fileName, ReadOnlyMemory<byte> content, CancellationToken cancellationToken);

    Task DeleteAsync(string relativePath, CancellationToken cancellationToken);

    string? Resolve(string relativePath);
}
