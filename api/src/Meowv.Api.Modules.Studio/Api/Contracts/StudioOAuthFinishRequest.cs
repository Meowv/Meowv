namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioOAuthFinishRequest(string? State, string? Proof);
