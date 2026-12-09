namespace Meowv.Api.Modules.OS.Domain.Shared;

public interface IOSClock
{
    DateTimeOffset UtcNow { get; }
}