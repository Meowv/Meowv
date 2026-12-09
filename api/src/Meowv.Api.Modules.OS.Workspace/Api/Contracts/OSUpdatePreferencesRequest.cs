using System.ComponentModel.DataAnnotations;
using System.Text.Json;

namespace Meowv.Api.Modules.OS.Workspace.Api.Contracts;

public sealed class OSUpdatePreferencesRequest
{
    [Required] public Dictionary<string, JsonElement> Preferences { get; set; } = [];
}