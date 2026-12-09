using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Domain.Desktop;

[JsonConverter(typeof(OSEnumConverter<DesktopItemType>))]
public enum DesktopItemType
{
    App,
    Link,
    Folder,
    Widget
}