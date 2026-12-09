
namespace Meowv.Api.Modules.OS.Shared.Configuration;

public sealed class OSOptions
{
    public const string SectionName = "Modules:MeowvOS";
    public bool Enabled { get; set; } = true;
    public string AvatarDirectory { get; set; } = "meowvos/user-assets";
    public int AvatarMaxBytes { get; set; } = OSDesktopLimits.MaxAvatarBytes;
}