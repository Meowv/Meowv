using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Domain.Desktop;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class DesktopLayout
{
    public List<List<DesktopItem>> Pages { get; set; } = [];
}