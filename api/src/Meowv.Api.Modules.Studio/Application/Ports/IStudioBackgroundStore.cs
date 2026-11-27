namespace Meowv.Api.Modules.Studio.Application.Ports;

public interface IStudioBackgroundStore
{
    Task<StudioBackground?> GetAsync(Guid userId, CancellationToken cancellationToken);

    Task<bool> SaveAsync(Guid userId, StudioBackground background, CancellationToken cancellationToken);

    Task<bool> DeleteAsync(Guid userId, DateTimeOffset now, CancellationToken cancellationToken);
}
