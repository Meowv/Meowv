namespace Meowv.Api.Music.Playback.Contracts;

/// <summary>VIP 展示状态；仅用于界面提示，不作为播放授权依据。</summary>
internal sealed record MusicAccess(bool MembershipGranted, bool MembershipAvailable);
