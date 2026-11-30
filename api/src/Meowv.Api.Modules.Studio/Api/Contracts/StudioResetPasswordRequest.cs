using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed class StudioResetPasswordRequest
{
    [Required] [StringLength(512)] public string Token { get; set; } = string.Empty;

    [Required]
    [StringLength(200)]
    [JsonPropertyName("new_password")]
    public string NewPassword { get; set; } = string.Empty;
}