using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed class StudioChangePasswordRequest
{
    [Required]
    [StringLength(200)]
    [JsonPropertyName("current_password")]
    public string CurrentPassword { get; set; } = string.Empty;

    [Required]
    [StringLength(200)]
    [JsonPropertyName("new_password")]
    public string NewPassword { get; set; } = string.Empty;
}