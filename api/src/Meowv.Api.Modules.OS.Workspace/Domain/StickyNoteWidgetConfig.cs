using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Workspace.Domain;

public sealed class StickyNoteWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.StickyNote;

    public string? Mode { get; set; }

    public string? NoteId { get; set; }

    [JsonExtensionData] public Dictionary<string, JsonElement>? UnknownFields { get; set; }
}