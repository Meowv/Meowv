using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Workspace.Layouts;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed class DesktopLayout
{
    public List<List<DesktopItem>> Pages { get; set; } = [];
}