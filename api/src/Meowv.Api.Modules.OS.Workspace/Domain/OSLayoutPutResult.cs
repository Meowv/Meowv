namespace Meowv.Api.Modules.OS.Workspace.Domain;

public sealed class OSLayoutPutResult
{
    public OSLayoutPutStatus Status { get; set; }

    public OSLayout? Current { get; set; }
}