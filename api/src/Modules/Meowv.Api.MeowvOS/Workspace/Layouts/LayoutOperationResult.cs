namespace Meowv.Api.MeowvOS.Workspace.Layouts;

internal sealed class LayoutOperationResult
{
    public LayoutPutStatus Status { get; set; }

    public LayoutEnvelope Envelope { get; set; } = new();
}