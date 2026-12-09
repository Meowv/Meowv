namespace Meowv.Api.MeowvOS.Workspace.Layouts;

internal sealed class LayoutPutResult
{
    public LayoutPutStatus Status { get; set; }

    public LayoutDocument? Current { get; set; }
}