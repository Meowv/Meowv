
namespace Meowv.Api.Modules.OS.Domain.Desktop;

public sealed class OSLayoutOperationResult
{
    public OSLayoutPutStatus Status { get; set; }

    public LayoutEnvelope Envelope { get; set; } = new();
}