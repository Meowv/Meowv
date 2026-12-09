namespace Meowv.Api.Modules.OS.Api.Contracts.Shared;

public sealed class OSMessageResponse
{
    public OSMessageResponse()
    {
    }

    public OSMessageResponse(string message)
    {
        Message = message;
    }

    public string Message { get; set; } = string.Empty;
}