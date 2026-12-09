namespace Meowv.Api.Infrastructure.Authentication;

public interface IAccessCodeValidator
{
    bool Verify(string? code, out int version);
    int GetVersion();
}