using System.Text.Json;

namespace Meowv.Api.Modules.OS.Workspace.Infrastructure;

public sealed class OSLayoutCodec : IOSLayoutCodec
{
    public DesktopLayout Deserialize(string json)
    {
        var layout = JsonSerializer.Deserialize(json, WorkspaceJsonContext.Default.DesktopLayout) ?? new DesktopLayout();
        if (layout.Pages is not null)
            foreach (var page in layout.Pages)
                ClearUnknownStickyNoteFields(page);
        return layout;
    }

    public string Serialize(DesktopLayout layout)
    {
        return JsonSerializer.Serialize(layout, WorkspaceJsonContext.Default.DesktopLayout);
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