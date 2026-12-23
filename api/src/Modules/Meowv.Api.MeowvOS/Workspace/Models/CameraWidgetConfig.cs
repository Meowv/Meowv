using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Workspace.Models;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed class CameraWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Camera;
}