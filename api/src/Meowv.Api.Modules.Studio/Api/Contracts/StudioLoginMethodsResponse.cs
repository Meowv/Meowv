namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioLoginMethodsResponse(bool PasswordAvailable, StudioLinkedIdentity[] Identities);
