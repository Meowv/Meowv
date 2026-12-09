
namespace Meowv.Api.Modules.OS.Workspace.Application.Ports;

public interface IOSLayoutCodec
{
    DesktopLayout Deserialize(string json);

    string Serialize(DesktopLayout layout);
}