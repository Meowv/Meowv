using System.ComponentModel.DataAnnotations;

namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed class StudioVerifyEmailRequest
{
    [Required] [StringLength(512)] public string Token { get; set; } = string.Empty;
}