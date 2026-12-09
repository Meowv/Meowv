namespace Meowv.Api.Chat.Http;

internal sealed class ChatException(string code, string message, int status = 400) : Exception(message)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}