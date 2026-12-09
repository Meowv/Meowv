using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Workspace.Models;

[JsonConverter(typeof(WireEnumConverter<WidgetSize>))]
internal enum WidgetSize
{
    Small,
    Medium,
    Large,
    Tall,
    XLarge,
    Slim,
    Portrait,
    Mini
}