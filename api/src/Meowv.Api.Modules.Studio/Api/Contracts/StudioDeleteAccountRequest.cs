using System.ComponentModel.DataAnnotations;

namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed class StudioDeleteAccountRequest
{
    [Required] [StringLength(200)] public string Password { get; set; } = string.Empty;
}