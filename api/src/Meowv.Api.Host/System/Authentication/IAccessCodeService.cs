namespace Meowv.Api.Host.System.Authentication;

internal interface IAccessCodeService : IAccessCodeValidator
{
    string? CreateIfMissing();
    string Rotate();
}