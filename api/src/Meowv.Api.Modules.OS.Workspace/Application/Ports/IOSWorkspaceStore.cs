namespace Meowv.Api.Modules.OS.Workspace.Application.Ports;

public interface IOSWorkspaceStore
{
    Task<OSPreferences?> GetPreferencesAsync(Guid userId, CancellationToken cancellationToken);
    Task<(bool Saved, OSPreferences? Current)> PutPreferencesAsync(OSPreferences document, long expectedRevision, CancellationToken cancellationToken);
    Task<OSLayout?> GetLayoutAsync(Guid userId, CancellationToken cancellationToken);
    Task<OSLayoutPutResult> PutLayoutAsync(Guid userId, string json, long expectedRevision, DateTimeOffset now, CancellationToken cancellationToken);
}
