using System.ComponentModel.DataAnnotations;

namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed class StudioRoleRequest
{
    [Required] [StringLength(16)] public string Role { get; set; } = string.Empty;
}