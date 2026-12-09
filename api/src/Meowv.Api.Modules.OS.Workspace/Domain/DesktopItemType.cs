using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Workspace.Domain;

[JsonConverter(typeof(OSEnumConverter<DesktopItemType>))]
public enum DesktopItemType
{
    App,
    Link,
    Folder,
    Widget
}