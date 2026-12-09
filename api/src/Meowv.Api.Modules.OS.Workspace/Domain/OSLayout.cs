namespace Meowv.Api.Modules.OS.Workspace.Domain;

public sealed class OSLayout
{
    public Guid UserId { get; set; }

    public string Json { get; set; } = "{}";

    public long Revision { get; set; }

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}