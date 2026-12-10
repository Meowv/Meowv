using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Workspace.Preferences.Contracts;

internal sealed class PreferencesResponse
{
    public long Revision { get; set; }

    public Dictionary<string, JsonElement> Preferences { get; set; } = [];

    [JsonPropertyName("updated_at")] public DateTimeOffset? UpdatedAt { get; set; }
}