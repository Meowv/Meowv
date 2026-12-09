using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Domain.Desktop;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class DesktopPosition
{
    public required int Col { get; set; }

    public required int Row { get; set; }
}