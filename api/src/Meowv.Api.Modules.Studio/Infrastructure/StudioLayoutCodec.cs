using System.Text.Json;

namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioLayoutCodec : IStudioLayoutCodec
{
    public DesktopLayout Deserialize(string json)
    {
        var layout = JsonSerializer.Deserialize(json, StudioJsonContext.Default.DesktopLayout) ?? new DesktopLayout();
        if (layout.Pages is not null)
        {
            foreach (var page in layout.Pages)
                ClearUnknownStickyNoteFields(page);
        }
        return layout;
    }

    public string Serialize(DesktopLayout layout)
    {
        return JsonSerializer.Serialize(layout, StudioJsonContext.Default.DesktopLayout);
    }

    private static void ClearUnknownStickyNoteFields(IReadOnlyList<DesktopItem>? items)
    {
        if (items is null) return;
        foreach (var item in items)
        {
            if (item?.WidgetConfig is StickyNoteWidgetConfig sticky)
                sticky.UnknownFields = null;
            ClearUnknownStickyNoteFields(item?.Children);
        }
    }
}