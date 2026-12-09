using System.Text;

namespace Meowv.Api.Modules.OS.Workspace.Application;

public sealed class OSLayoutService(
    IOSWorkspaceStore store,
    IOSLayoutCodec codec,
    IOSClock clock)
{
    public async Task<LayoutEnvelope> GetEnvelopeAsync(Guid userId, CancellationToken cancellationToken)
    {
        var row = await store.GetLayoutAsync(userId, cancellationToken);
        return Envelope(row);
    }

    public async Task<OSAccountResult<OSLayoutOperationResult>> PutAsync(
        Guid userId,
        DesktopLayout layout,
        long expectedRevision,
        CancellationToken cancellationToken)
    {
        var validation = OSLayoutValidator.Validate(layout);
        if (!validation.IsValid)
        {
            var first = validation.Errors.First();
            return OSAccountResult<OSLayoutOperationResult>.Failure(first.Code, first.Message);
        }

        var json = codec.Serialize(layout);
        if (Encoding.UTF8.GetByteCount(json) > OSDesktopLimits.MaxLayoutJsonBytes)
            return OSAccountResult<OSLayoutOperationResult>.Failure(OSErrorCodes.PayloadTooLarge, "布局超过 2 MiB 上限。");

        var result = await store.PutLayoutAsync(userId, json, expectedRevision, clock.UtcNow, cancellationToken);
        return OSAccountResult<OSLayoutOperationResult>.Success(new OSLayoutOperationResult
        {
            Status = result.Status,
            Envelope = Envelope(result.Current)
        });
    }

    private LayoutEnvelope Envelope(OSLayout? row)
    {
        if (row is null) return new LayoutEnvelope { Layout = null, UpdatedAt = null, Revision = 0, Exists = false };
        var layout = codec.Deserialize(row.Json);
        return new LayoutEnvelope { Layout = layout, UpdatedAt = row.UpdatedAt, Revision = row.Revision, Exists = true };
    }
}