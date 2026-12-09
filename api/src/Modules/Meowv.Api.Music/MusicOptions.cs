namespace Meowv.Api.Music;

internal sealed class MusicOptions
{
    public MusicProviderOptions Providers { get; set; } = new();
    public bool Enabled { get; set; }
    public bool RollingRecommendationsEnabled { get; set; }
    public int RequestsPerMinute { get; set; } = 60;
    public int MaxConcurrentRequests { get; set; } = 4;
    internal bool BindingFailed { get; set; }
}
