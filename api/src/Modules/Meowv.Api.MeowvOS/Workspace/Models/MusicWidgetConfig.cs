namespace Meowv.Api.MeowvOS.Workspace.Models;

internal sealed class MusicWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Music;

    public string Variant { get; set; } = "artwork";
}