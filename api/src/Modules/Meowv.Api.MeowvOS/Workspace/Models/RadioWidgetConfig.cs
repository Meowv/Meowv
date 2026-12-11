namespace Meowv.Api.MeowvOS.Workspace.Models;

internal sealed class RadioWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Radio;

    public string Variant { get; set; } = "artwork";
}