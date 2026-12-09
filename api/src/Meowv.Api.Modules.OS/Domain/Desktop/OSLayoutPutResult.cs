namespace Meowv.Api.Modules.OS.Domain.Desktop;

public sealed class OSLayoutPutResult
{
    public OSLayoutPutStatus Status { get; set; }

    public OSLayout? Current { get; set; }
}