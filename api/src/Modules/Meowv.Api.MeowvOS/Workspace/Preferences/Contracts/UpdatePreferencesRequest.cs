using System.ComponentModel.DataAnnotations;
using System.Text.Json;

namespace Meowv.Api.MeowvOS.Workspace.Preferences.Contracts;

internal sealed class UpdatePreferencesRequest
{
    [Required] public Dictionary<string, JsonElement> Preferences { get; set; } = [];
}