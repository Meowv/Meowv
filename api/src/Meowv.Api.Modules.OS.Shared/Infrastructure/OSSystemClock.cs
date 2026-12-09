
namespace Meowv.Api.Modules.OS.Shared.Infrastructure;

public sealed class OSSystemClock : IOSClock
{
    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow;
}