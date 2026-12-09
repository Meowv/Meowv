namespace Meowv.Api.MeowvOS.Workspace.Layouts;

internal sealed class LayoutDocument
{
    public Guid UserId { get; set; }

    public string Json { get; set; } = "{}";

    public long Revision { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}