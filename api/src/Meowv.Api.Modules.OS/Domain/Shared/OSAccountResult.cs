namespace Meowv.Api.Modules.OS.Domain.Shared;

public sealed class OSAccountResult<T>
{
    private OSAccountResult(T? value, string? errorCode, string? errorMessage)
    {
        Value = value;
        ErrorCode = errorCode;
        ErrorMessage = errorMessage;
    }

    public T? Value { get; }

    public string? ErrorCode { get; }

    public string? ErrorMessage { get; }

    public bool Ok => ErrorCode is null;

    public static OSAccountResult<T> Success(T value)
    {
        return new OSAccountResult<T>(value, null, null);
    }

    public static OSAccountResult<T> Failure(string code, string message)
    {
        return new OSAccountResult<T>(default, code, message);
    }
}