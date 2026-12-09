
namespace Meowv.Api.Modules.OS.Infrastructure.Shared;

public sealed class OSSystemClock : IOSClock
{
    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow;
}