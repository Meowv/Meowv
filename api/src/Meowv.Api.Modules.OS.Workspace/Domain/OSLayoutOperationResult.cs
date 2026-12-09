
namespace Meowv.Api.Modules.OS.Workspace.Domain;

public sealed class OSLayoutOperationResult
{
    public OSLayoutPutStatus Status { get; set; }

    public LayoutEnvelope Envelope { get; set; } = new();
}