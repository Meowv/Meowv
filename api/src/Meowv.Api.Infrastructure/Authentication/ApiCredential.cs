namespace Meowv.Api.Infrastructure.Authentication;

public readonly record struct ApiCredential(ApiCredentialState State, string? Value)
{
    public bool Present => State != ApiCredentialState.Missing;
}