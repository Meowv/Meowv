namespace Meowv.Api.Camera.Access.Contracts;

internal sealed record CameraGrantSummary(Guid UserId, string GrantId, DateTimeOffset GrantedAt);
