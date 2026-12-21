namespace Meowv.Api.MeowvOS.Workspace.Models;

internal sealed class WoodenFishWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.WoodenFish;
    public string Tone { get; set; } = "classic";
    public string Feedback { get; set; } = "merit";
}