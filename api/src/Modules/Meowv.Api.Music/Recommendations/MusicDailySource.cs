namespace Meowv.Api.Music.Recommendations;

internal sealed record MusicDailySource(string Source, DateTimeOffset CapturedAt, DateTimeOffset SourceUpdatedAt, bool Stale);