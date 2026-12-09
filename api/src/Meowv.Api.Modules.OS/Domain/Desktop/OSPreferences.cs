namespace Meowv.Api.Modules.OS.Domain.Desktop;

public sealed class OSPreferences
{
    public Guid UserId { get; set; }

    public long Revision { get; set; }

    public string Json { get; set; } = "{}";

    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}