using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Workspace.Domain;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed class DesktopPosition
{
    public required int Col { get; set; }

    public required int Row { get; set; }
}