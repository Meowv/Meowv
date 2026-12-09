namespace Meowv.Api.Music.Providers;

internal interface IMusicLyricsProvider
{
    Task<string?> LyricsAsync(string sourceId, CancellationToken ct);
}