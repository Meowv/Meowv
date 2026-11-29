namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioOAuthStartResponse(string AuthorizationUrl, string State, string Proof);
