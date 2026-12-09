using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Workspace.Models;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed class DesktopPosition
{
    public required int Col { get; set; }

    public required int Row { get; set; }
}