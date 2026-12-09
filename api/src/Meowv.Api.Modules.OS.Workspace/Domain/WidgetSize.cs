using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Workspace.Domain;

[JsonConverter(typeof(OSEnumConverter<WidgetSize>))]
public enum WidgetSize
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