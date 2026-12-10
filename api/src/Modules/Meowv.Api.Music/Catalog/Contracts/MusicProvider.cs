namespace Meowv.Api.Music.Catalog.Contracts;

internal sealed record MusicProvider(string Id, string DisplayName, string Status, string[] Capabilities, bool SupportsFullTrack);