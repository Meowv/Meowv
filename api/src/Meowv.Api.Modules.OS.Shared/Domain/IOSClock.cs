namespace Meowv.Api.Modules.OS.Shared.Domain;

public interface IOSClock
{
    DateTimeOffset UtcNow { get; }
}