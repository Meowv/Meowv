using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Workspace.Models;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
internal sealed class BooksContinueWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.BooksContinue;
}