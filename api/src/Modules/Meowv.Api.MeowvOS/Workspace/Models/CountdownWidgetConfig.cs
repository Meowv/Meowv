namespace Meowv.Api.MeowvOS.Workspace.Models;

internal sealed class CountdownWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Countdown;

    public string TargetDate { get; set; } = string.Empty;

    public string EventName { get; set; } = string.Empty;

    public string? Emoji { get; set; }

    public string? Message { get; set; }

    public string? Background { get; set; }

    public string? PhotoId { get; set; }

    public string? Appearance { get; set; }

    public string? Repeat { get; set; }

    public string? CountMode { get; set; }

    public string? ClockDisplay { get; set; }

    public string? StartedAt { get; set; }
}