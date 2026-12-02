namespace Meowv.Api.Modules.Studio.Configuration;

public sealed class StudioOptions
{
    public const string SectionName = "Modules:Studio";
    public bool Enabled { get; set; } = true;
    public string AvatarDirectory { get; set; } = "studio/user-assets";
    public int AvatarMaxBytes { get; set; } = StudioDesktopLimits.MaxAvatarBytes;
}