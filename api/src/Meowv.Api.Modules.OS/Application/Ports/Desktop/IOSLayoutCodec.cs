
namespace Meowv.Api.Modules.OS.Application.Ports.Desktop;

public interface IOSLayoutCodec
{
    DesktopLayout Deserialize(string json);

    string Serialize(DesktopLayout layout);
}