using System.ComponentModel.DataAnnotations;

namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed class StudioSetupAdminRequest
{
    [Required] [StringLength(15)] public string Username { get; set; } = string.Empty;

    [Required] [StringLength(254)] public string Email { get; set; } = string.Empty;

    [Required] [StringLength(200)] public string Password { get; set; } = string.Empty;
}