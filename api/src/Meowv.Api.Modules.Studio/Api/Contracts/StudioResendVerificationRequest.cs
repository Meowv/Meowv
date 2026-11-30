using System.ComponentModel.DataAnnotations;

namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed class StudioResendVerificationRequest
{
    [Required] [StringLength(254)] public string Email { get; set; } = string.Empty;
}