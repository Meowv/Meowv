namespace Meowv.Api.Music.Playback.Contracts;

internal sealed record MusicAudio(string Url, string? MimeType, long? DurationMs, DateTime? ExpiresAt, bool Seekable);