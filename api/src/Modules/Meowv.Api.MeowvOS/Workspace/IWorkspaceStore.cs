namespace Meowv.Api.MeowvOS.Workspace;

internal interface IWorkspaceStore
{
    Task<PreferenceDocument?> GetPreferencesAsync(Guid userId, CancellationToken cancellationToken);
    Task<(bool Saved, PreferenceDocument? Current)> PutPreferencesAsync(PreferenceDocument document, long expectedRevision, CancellationToken cancellationToken);
    Task<LayoutDocument?> GetLayoutAsync(Guid userId, CancellationToken cancellationToken);
    Task<LayoutPutResult> PutLayoutAsync(Guid userId, string json, long expectedRevision, DateTimeOffset now, CancellationToken cancellationToken);
}