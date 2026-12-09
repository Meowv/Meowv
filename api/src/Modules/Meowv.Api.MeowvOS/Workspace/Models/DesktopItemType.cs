using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Workspace.Models;

[JsonConverter(typeof(WireEnumConverter<DesktopItemType>))]
internal enum DesktopItemType
{
    App,
    Link,
    Folder,
    Widget
}