namespace Meowv.Api.Music.Providers;

internal sealed class MusicProviderOptions
{
    public string QQMusicSkillApiKey { get; set; } = "";
    public bool QQMusicMemberEnabled { get; set; }
    public string QQMusicSessionKey { get; set; } = "";
}
