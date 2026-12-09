namespace Meowv.Api.MeowvOS.Workspace.Preferences;

internal sealed class PreferenceDocument
{
    public Guid UserId { get; set; }

    public long Revision { get; set; }

    public string Json { get; set; } = "{}";

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}