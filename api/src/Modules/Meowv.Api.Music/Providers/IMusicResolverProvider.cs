namespace Meowv.Api.Music.Providers;

internal interface IMusicResolverProvider
{
    Task<MusicResolvedTrack> ResolveAsync(MusicResolveRequest request, CancellationToken ct);
}