namespace Meowv.Api.Modules.Studio.Application.Ports;

public interface IStudioIdentityStore
{
    Task<StudioLinkedIdentity[]> ListAsync(Guid userId, CancellationToken cancellationToken);

    // Only a server-side provider adapter may supply a verified subject.
    Task<bool> LinkVerifiedSubjectAsync(Guid userId, string provider, string subject, DateTimeOffset now, CancellationToken cancellationToken);

    Task<bool> UnlinkAsync(Guid userId, string provider, bool requireVerifiedEmail, CancellationToken cancellationToken);
}
