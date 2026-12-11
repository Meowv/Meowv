using System.Text.Json;

namespace Meowv.Api.MeowvOS.Workspace.Layouts;

internal sealed class LayoutCodec : ILayoutCodec
{
    public DesktopLayout Deserialize(string json)
    {
        return JsonSerializer.Deserialize(json, WorkspaceJsonContext.Default.DesktopLayout) ?? new DesktopLayout();
    }

    public string Serialize(DesktopLayout layout)
    {
        return JsonSerializer.Serialize(layout, WorkspaceJsonContext.Default.DesktopLayout);
    }
}