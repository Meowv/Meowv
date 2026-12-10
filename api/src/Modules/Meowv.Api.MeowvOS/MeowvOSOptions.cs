namespace Meowv.Api.MeowvOS;

internal sealed class MeowvOSOptions
{
    public const string SectionName = "Modules:MeowvOS";
    internal bool BindingFailed { get; set; }
    public bool Enabled { get; set; } = true;
    public string AvatarDirectory { get; set; } = "meowvos/user-assets";
    public int AvatarMaxBytes { get; set; } = AvatarLimits.MaxBytes;
}