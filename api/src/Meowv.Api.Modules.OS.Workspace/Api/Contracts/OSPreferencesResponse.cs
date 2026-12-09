using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Workspace.Api.Contracts;

public sealed class OSPreferencesResponse
{
    public long Revision { get; set; }

    public Dictionary<string, JsonElement> Preferences { get; set; } = [];

    [JsonPropertyName("updated_at")] public DateTimeOffset? UpdatedAt { get; set; }
}