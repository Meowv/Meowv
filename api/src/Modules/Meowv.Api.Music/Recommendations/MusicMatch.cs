namespace Meowv.Api.Music.Recommendations;

internal sealed record MusicMatch(double Confidence, bool Equivalent, string Edition);