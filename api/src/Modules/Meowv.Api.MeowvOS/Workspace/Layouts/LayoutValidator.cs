namespace Meowv.Api.MeowvOS.Workspace.Layouts;

internal static class LayoutValidator
{
    public static LayoutValidationResult Validate(DesktopLayout layout)
    {
        ArgumentNullException.ThrowIfNull(layout);

        var result = new LayoutValidationResult();

        if (layout.Pages.Count == 0)
        {
            result.Error("invalid_pages", "pages", "Layout must contain at least one page.");
            return result;
        }

        if (layout.Pages.Count > DesktopLimits.MaxPages)
            result.Error("too_many_pages", "pages", $"Layout has {layout.Pages.Count} pages; the maximum is {DesktopLimits.MaxPages}.");


        var seenIds = new Dictionary<string, string>(StringComparer.Ordinal);
        var itemCount = 0;

        for (var pageIndex = 0; pageIndex < layout.Pages.Count; pageIndex++)
        {
            var page = layout.Pages[pageIndex];

            for (var itemIndex = 0; itemIndex < page.Count; itemIndex++)
                ValidateItem(page[itemIndex], $"pages[{pageIndex}][{itemIndex}]", 1, seenIds, result, ref itemCount);
        }


        if (itemCount > DesktopLimits.MaxItems)
            result.Error("too_many_items", "pages", $"Layout has {itemCount} items; the maximum is {DesktopLimits.MaxItems}.");

        return result;
    }

    private static void ValidateItem(
        DesktopItem? item,
        string path,
        int depth,
        Dictionary<string, string> seenIds,
        LayoutValidationResult result,
        ref int itemCount)
    {
        if (item is null)
        {
            result.Error("null_item", path, "Item must be an object, not null.");
            return;
        }

        // Built-in app shortcuts do not count toward the user item limit.
        if (item is not
            {
                Type: DesktopItemType.App, Id: "app-settings" or "app-explore" or "app-wallpaper" or "app-widgets" or "app-notes" or
                "app-apps" or "app-clock" or "app-weather" or "app-calendar" or "app-calculator"
            })
            itemCount++;

        if (string.IsNullOrWhiteSpace(item.Id))
            result.Error("missing_id", path, "Item id is required.");
        else if (item.Id.Length > DesktopLimits.MaxIdLength)
            result.Error("id_too_long", path, $"Item id exceeds {DesktopLimits.MaxIdLength} characters.");
        else if (!seenIds.TryAdd(item.Id, path)) result.Error("duplicate_id", path, $"Duplicate id '{item.Id}'; first seen at {seenIds[item.Id]}.");

        if (string.IsNullOrWhiteSpace(item.Title))
            result.Warn("empty_title", path, "Item has no title; the UI will render an empty label.");
        else if (item.Title.Length > DesktopLimits.MaxTitleLength)
            result.Error("title_too_long", $"{path}.title", $"Title exceeds {DesktopLimits.MaxTitleLength} characters.");

        if (item.Url is { Length: > DesktopLimits.MaxUrlLength })
            result.Error("url_too_long", $"{path}.url", $"URL exceeds {DesktopLimits.MaxUrlLength} characters.");

        if (item.Icon is { Length: > DesktopLimits.MaxIconLength })
            result.Error("icon_too_large", $"{path}.icon", $"Icon exceeds {DesktopLimits.MaxIconLength} characters.");

        if (item.Position is { } position &&
            (depth != 1 || position.Col is < 0 or > DesktopLimits.MaxGridColumn ||
             position.Row is < 0 or > DesktopLimits.MaxGridRow))
            result.Error("invalid_position", $"{path}.position", "A desktop position must be on the page grid.");


        if (item.Type != DesktopItemType.Folder && item.Children is not null)
            result.Error("children_on_non_folder", path, "Only folders may contain children.");

        if (item.WidgetSize == WidgetSize.Mini &&
            item is not { Type: DesktopItemType.Widget, WidgetType: WidgetType.Calculator or WidgetType.Clock or WidgetType.Calendar or WidgetType.Countdown or WidgetType.Radio or WidgetType.Music })
            result.Error("invalid_widget_size", $"{path}.widgetSize", "'mini' is reserved for calculator, clock, calendar, countdown, radio and music widgets.");

        switch (item.Type)
        {
            case DesktopItemType.Link:
            case DesktopItemType.App:
                if (item is { Type: DesktopItemType.Link, Url: null })
                    result.Error("link_without_url", path, "Link item must have a url.");
                else if (item.Url is not null && !LinkUrlPolicy.IsAllowed(item.Url, out var reason))
                    result.Error("unsafe_url", $"{path}.url", reason ?? "URL is not allowed.");

                break;

            case DesktopItemType.Folder:
                if (item.Url is not null)
                    result.Warn("url_on_folder", path, "Folders do not navigate; the url will be ignored.");

                if (depth >= DesktopLimits.MaxFolderDepth && item.Children is { Count: > 0 })
                {
                    result.Error("folder_too_deep", path, $"Folder nesting exceeds the maximum depth of {DesktopLimits.MaxFolderDepth}.");
                    break;
                }

                if (item.Children is null) break;

                for (var childIndex = 0; childIndex < item.Children.Count; childIndex++)
                {
                    var child = item.Children[childIndex];
                    if (ReferenceEquals(child, item))
                    {
                        result.Error("folder_cycle", $"{path}.children[{childIndex}]", "Folder cannot contain itself.");
                        continue;
                    }

                    ValidateItem(child, $"{path}.children[{childIndex}]", depth + 1, seenIds, result, ref itemCount);
                }

                break;

            case DesktopItemType.Widget:
                ValidateWidget(item, path, result);
                break;

            default:
                result.Error("unknown_type", path, $"Unknown item type '{item.Type}'.");
                break;
        }
    }


    private static void ValidateWidget(DesktopItem item, string path, LayoutValidationResult result)
    {
        if (item.WidgetType is null)
        {
            result.Error("widget_without_type", path, "Widget item must declare widgetType.");
            return;
        }

        if (item.WidgetSize is null)
            result.Warn("widget_without_size", path, "Widget has no size; 'medium' will be assumed.");

        if (item.WidgetOpacity is { } opacity &&
            (opacity < DesktopLimits.MinWidgetOpacity || opacity > DesktopLimits.MaxWidgetOpacity))
            result.Error("opacity_out_of_range", $"{path}.widgetOpacity",
                $"Opacity {opacity} is outside {DesktopLimits.MinWidgetOpacity}–{DesktopLimits.MaxWidgetOpacity}.");

        if (item.Url is not null)
            result.Warn("url_on_widget", path, "Widgets do not navigate; the url will be ignored.");

        if (item.WidgetType == WidgetType.StickyNote)
        {
            if (item.WidgetSize is not (null or WidgetSize.Small or WidgetSize.Medium or WidgetSize.Large))
                result.Error("sticky_note_size_invalid", $"{path}.widgetSize", "Invalid sticky note size.");

            if (item.WidgetConfig is not StickyNoteWidgetConfig sticky || sticky.Mode is not "single")
                result.Error("sticky_note_mode_invalid", $"{path}.widgetConfig.mode", "Invalid sticky note mode.");
            else if (!Guid.TryParseExact(sticky.NoteId, "D", out var id) || sticky.NoteId != id.ToString("D"))
                result.Error("sticky_note_id_invalid", $"{path}.widgetConfig.noteId", "A sticky note requires a valid note id.");
        }

        if (item.WidgetConfig is CalendarWidgetConfig { Variant: not ("date" or "month") })
            result.Error("calendar_variant_invalid", $"{path}.widgetConfig.variant", "Invalid calendar variant.");

        // Accept legacy sizes from existing clients and backups. MeowvOS expands it during layout restore.
        if (item.WidgetType is WidgetType.Music or WidgetType.Radio &&
            item.WidgetSize is not (null or WidgetSize.Mini or WidgetSize.Small or WidgetSize.Medium or WidgetSize.Large))
            result.Error("invalid_widget_size", $"{path}.widgetSize", "Invalid media widget size.");

        if (item.WidgetConfig is MusicWidgetConfig { Variant: not ("artwork" or "vinyl" or "daily") } or
                RadioWidgetConfig { Variant: not ("artwork" or "waveform") } ||
            item is { WidgetConfig: MusicWidgetConfig { Variant: "daily" }, WidgetSize: not (null or WidgetSize.Medium) })
            result.Error("media_variant_invalid", $"{path}.widgetConfig.variant", "Invalid media widget variant.");

        if (item.WidgetConfig is WeatherWidgetConfig weather)
        {
            if (weather.LocationMode is not (null or "auto" or "manual"))
                result.Error("weather_location_mode_invalid", $"{path}.widgetConfig.locationMode", "Invalid weather location mode.");
            if (weather.Location is { } location)
            {
                if (location.Id <= 0 || string.IsNullOrWhiteSpace(location.Name) || location.Name.Length > 120 ||
                    location.Name.Any(char.IsControl) ||
                    !double.IsFinite(location.Latitude) || location.Latitude is < -90 or > 90 ||
                    !double.IsFinite(location.Longitude) || location.Longitude is < -180 or > 180 ||
                    (location.CountryCode is { } code && (code.Length != 2 || !code.All(char.IsAsciiLetter))))
                    result.Error("weather_location_invalid", $"{path}.widgetConfig.location", "Invalid weather location.");
            }
            else if (weather.LocationMode == "manual")
            {
                result.Error("weather_location_missing", $"{path}.widgetConfig.location", "Manual weather needs a selected location.");
            }
        }

        if (item.WidgetConfig is not null && item.WidgetConfig.Type != item.WidgetType)
            result.Error("widget_config_mismatch", $"{path}.widgetConfig",
                $"widgetConfig type '{item.WidgetConfig.Type}' does not match widgetType '{item.WidgetType}'.");
    }
}