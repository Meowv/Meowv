namespace Meowv.Api.MeowvOS.Identity;

internal sealed class AccountResult<T>
{
    private AccountResult(T? value, string? errorCode, string? errorMessage)
    {
        Value = value;
        ErrorCode = errorCode;
        ErrorMessage = errorMessage;
    }

    public T? Value { get; }

    public string? ErrorCode { get; }

    public string? ErrorMessage { get; }

    public bool Ok => ErrorCode is null;

    public static AccountResult<T> Success(T value)
    {
        return new AccountResult<T>(value, null, null);
    }

    public static AccountResult<T> Failure(string code, string message)
    {
        return new AccountResult<T>(default, code, message);
    }
}