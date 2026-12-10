namespace Meowv.Api.Music.Recommendations;

internal sealed record MusicDailyItem(MusicTrack Track, MusicDailyRank[] Ranks);