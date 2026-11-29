namespace Meowv.Api.Modules.Studio.Application.Ports;

public interface IStudioOAuthProvider
{
    string Name { get; }
    bool Enabled { get; }
    string Authorize(string callback, string state, string challenge);
    Task<StudioOAuthIdentity> ExchangeAsync(string callback, string code, string verifier, CancellationToken cancellationToken);
}
