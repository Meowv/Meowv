using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Workspace.Domain;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class DesktopLayout
{
    public List<List<DesktopItem>> Pages { get; set; } = [];
}