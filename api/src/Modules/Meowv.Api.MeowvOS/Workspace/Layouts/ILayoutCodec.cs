namespace Meowv.Api.MeowvOS.Workspace.Layouts;

internal interface ILayoutCodec
{
    DesktopLayout Deserialize(string json);

    string Serialize(DesktopLayout layout);
}