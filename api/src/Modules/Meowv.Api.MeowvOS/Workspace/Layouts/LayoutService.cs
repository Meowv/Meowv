using System.Text;

namespace Meowv.Api.MeowvOS.Workspace.Layouts;

internal sealed class LayoutService(
    IWorkspaceStore store,
    ILayoutCodec codec,
    TimeProvider clock)
{
    public async Task<LayoutEnvelope> GetEnvelopeAsync(Guid userId, CancellationToken cancellationToken)
    {
        var row = await store.GetLayoutAsync(userId, cancellationToken);
        return Envelope(row);
    }

    public async Task<OperationResult<LayoutOperationResult>> PutAsync(
        Guid userId,
        DesktopLayout layout,
        long expectedRevision,
        CancellationToken cancellationToken)
    {
        var validation = LayoutValidator.Validate(layout);
        if (!validation.IsValid)
        {
            var first = validation.Errors.First();
            return OperationResult<LayoutOperationResult>.Failure(first.Code, first.Message);
        }

        var json = codec.Serialize(layout);
        if (Encoding.UTF8.GetByteCount(json) > DesktopLimits.MaxLayoutJsonBytes)
            return OperationResult<LayoutOperationResult>.Failure(ErrorCodes.PayloadTooLarge, "布局超过 2 MiB 上限。");

        var result = await store.PutLayoutAsync(userId, json, expectedRevision, clock.GetUtcNow(), cancellationToken);
        return OperationResult<LayoutOperationResult>.Success(new LayoutOperationResult
        {
            Status = result.Status,
            Envelope = Envelope(result.Current)
        });
    }

    private LayoutEnvelope Envelope(LayoutDocument? row)
    {
        if (row is null) return new LayoutEnvelope { Layout = null, UpdatedAt = null, Revision = 0, Exists = false };
        var layout = codec.Deserialize(row.Json);
        return new LayoutEnvelope { Layout = layout, UpdatedAt = row.UpdatedAt, Revision = row.Revision, Exists = true };
    }
}