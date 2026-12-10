namespace Meowv.Api.Identity;

internal sealed class IdentityOptions
{
    public const string SectionName = "Modules:Identity";

    internal bool BindingFailed { get; set; }

    public bool Enabled { get; set; } = true;
    public string AvatarDirectory { get; set; } = "identity/user-assets";
    public int AvatarMaxBytes { get; set; } = 2 * 1024 * 1024;
}
