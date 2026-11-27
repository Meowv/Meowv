namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioBackgroundResponse(string Reference, int FileSize, string ContentType, DateTimeOffset UpdatedAt);
