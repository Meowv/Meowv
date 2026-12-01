using System.Text;

namespace Meowv.Api.Modules.Studio.Application;

public sealed class StudioLayoutService(
    IStudioStore store,
    IStudioLayoutCodec codec,
    IStudioClock clock)
{
    public async Task<LayoutEnvelope> GetEnvelopeAsync(Guid userId, CancellationToken cancellationToken)
    {
        var row = await store.GetLayoutAsync(userId, cancellationToken);
        return Envelope(row);
    }

    public async Task<StudioAccountResult<StudioLayoutOperationResult>> PutAsync(
        Guid userId,
        DesktopLayout layout,
        long expectedRevision,
        CancellationToken cancellationToken)
    {
        RemoveRetiredWidgets(layout);
        var validation = StudioLayoutValidator.Validate(layout);
        if (!validation.IsValid)
        {
            var first = validation.Errors.First();
            return StudioAccountResult<StudioLayoutOperationResult>.Failure(first.Code, first.Message);
        }

        var json = codec.Serialize(layout);
        if (Encoding.UTF8.GetByteCount(json) > StudioDesktopLimits.MaxLayoutJsonBytes)
            return StudioAccountResult<StudioLayoutOperationResult>.Failure(StudioErrorCodes.PayloadTooLarge, "布局超过 2 MiB 上限。");

        var result = await store.PutLayoutAsync(userId, json, expectedRevision, clock.UtcNow, cancellationToken);
        return StudioAccountResult<StudioLayoutOperationResult>.Success(new StudioLayoutOperationResult
        {
            Status = result.Status,
            Envelope = Envelope(result.Current)
        });
    }

    private LayoutEnvelope Envelope(StudioLayout? row)
    {
        if (row is null) return new LayoutEnvelope { Layout = null, UpdatedAt = null, Revision = 0, Exists = false };
        var layout = codec.Deserialize(row.Json);
        RemoveRetiredWidgets(layout);
        return new LayoutEnvelope { Layout = layout, UpdatedAt = row.UpdatedAt, Revision = row.Revision, Exists = true };
    }

    private static void RemoveRetiredWidgets(DesktopLayout layout)
    {
        foreach (var page in layout.Pages)
            RemoveRetiredItems(page);
        RemoveRetiredItems(layout.Dock);
    }

    private static void RemoveRetiredItems(List<DesktopItem>? items)
    {
        if (items is null) return;
        items.RemoveAll(item => item is
        {
            Type: DesktopItemType.Widget, WidgetType:
            WidgetType.Stock or WidgetType.ExchangeRate or WidgetType.XiaohongshuHot or WidgetType.SystemMonitor or
            WidgetType.ItTools or WidgetType.BbcNews
        } or { Type: DesktopItemType.App, Id: "app-bookmarks" or "app-history" });
        foreach (var item in items)
            if (item.Children is { } children)
                RemoveRetiredItems(children);
    }
}