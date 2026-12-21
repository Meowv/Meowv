namespace Meowv.Api.MeowvOS.Workspace.Models;

internal sealed class PoetryWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Poetry;
    public string Variant { get; set; } = "plain";
    public string Refresh { get; set; } = "period";
}