namespace Meowv.Api.Music.Catalog.Contracts;

internal sealed record MusicSearchPage(MusicTrack[] Items, string? NextCursor, bool Partial, string[] Warnings);