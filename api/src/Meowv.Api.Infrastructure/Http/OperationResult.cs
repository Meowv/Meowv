namespace Meowv.Api.Infrastructure.Http;

/// <summary>业务操作结果：成功携带值，失败携带稳定错误码与消息。</summary>
public sealed class OperationResult<T>
{
    private OperationResult(T? value, string? errorCode, string? errorMessage)
    {
        Value = value;
        ErrorCode = errorCode;
        ErrorMessage = errorMessage;
    }

    public T? Value { get; }

    public string? ErrorCode { get; }

    public string? ErrorMessage { get; }

    public bool Ok => ErrorCode is null;

    public static OperationResult<T> Success(T value)
    {
        return new OperationResult<T>(value, null, null);
    }

    public static OperationResult<T> Failure(string code, string message)
    {
        return new OperationResult<T>(default, code, message);
    }
}
