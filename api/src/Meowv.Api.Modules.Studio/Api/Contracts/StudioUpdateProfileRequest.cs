using System.ComponentModel.DataAnnotations;

namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed class StudioUpdateProfileRequest
{
    [StringLength(15)] public string? Username { get; set; }

    [StringLength(254)] public string? Email { get; set; }
}