namespace Meowv.Api.MeowvOS.Workspace.Layouts;

internal static class LayoutValidator
{
    public static LayoutValidationResult Validate(DesktopLayout layout)
    {
        ArgumentNullException.ThrowIfNull(layout);

        var result = new LayoutValidationResult();

        switch (layout.Pages.Count)
        {
            case 0:
                result.Error("invalid_pages", "pages", "Layout must contain at least one page.");
                return result;
            case > DesktopLimits.MaxPages:
                result.Error("too_many_pages", "pages", $"Layout has {layout.Pages.Count} pages; the maximum is {DesktopLimits.MaxPages}.");
                break;
        }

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

    private static void ValidateItem(DesktopItem? item, string path, int depth, Dictionary<string, string> seenIds, LayoutValidationResult result, ref int itemCount)
    {
        if (item is null)
        {
            result.Error("null_item", path, "Item must be an object, not null.");
            return;
        }

        // Built-in app shortcuts do not count toward the user item limit.
        if (!IsBuiltInApp(item))
            itemCount++;

        ValidateCommonFields(item, path, depth, seenIds, result);
        ValidateItemType(item, path, depth, seenIds, result, ref itemCount);
    }

    private static bool IsBuiltInApp(DesktopItem item)
    {
        return item is
        {
            Type: DesktopItemType.App,
            Id: "app-settings" or "app-explore" or "app-wallpaper" or "app-widgets" or "app-notes" or
            "app-apps" or "app-clock" or "app-weather" or "app-calendar" or "app-calculator" or
            "app-radio" or "app-music" or
            "app-books" or "app-preview" or "app-camera" or "app-chat"
        };
    }

    private static void ValidateCommonFields(DesktopItem item, string path, int depth, Dictionary<string, string> seenIds, LayoutValidationResult result)
    {
        ValidateId(item.Id, path, seenIds, result);
        ValidateTitle(item.Title, path, result);
        ValidateUrlLength(item.Url, path, result);
        ValidateIconLength(item.Icon, path, result);
        ValidatePosition(item.Position, path, depth, result);
        ValidateChildrenOwner(item, path, result);
        ValidateMiniWidgetSize(item, path, result);
    }

    private static void ValidateId(string? id, string path, Dictionary<string, string> seenIds, LayoutValidationResult result)
    {
        if (string.IsNullOrWhiteSpace(id))
            result.Error("missing_id", path, "Item id is required.");
        else if (id.Length > DesktopLimits.MaxIdLength)
            result.Error("id_too_long", path, $"Item id exceeds {DesktopLimits.MaxIdLength} characters.");
        else if (!seenIds.TryAdd(id, path))
            result.Error("duplicate_id", path, $"Duplicate id '{id}'; first seen at {seenIds[id]}.");
    }

    private static void ValidateTitle(string? title, string path, LayoutValidationResult result)
    {
        if (string.IsNullOrWhiteSpace(title))
            result.Warn("empty_title", path, "Item has no title; the UI will render an empty label.");
        else if (title.Length > DesktopLimits.MaxTitleLength)
            result.Error("title_too_long", $"{path}.title", $"Title exceeds {DesktopLimits.MaxTitleLength} characters.");
    }

    private static void ValidateUrlLength(string? url, string path, LayoutValidationResult result)
    {
        if (url is { Length: > DesktopLimits.MaxUrlLength })
            result.Error("url_too_long", $"{path}.url", $"URL exceeds {DesktopLimits.MaxUrlLength} characters.");
    }

    private static void ValidateIconLength(string? icon, string path, LayoutValidationResult result)
    {
        if (icon is { Length: > DesktopLimits.MaxIconLength })
            result.Error("icon_too_large", $"{path}.icon", $"Icon exceeds {DesktopLimits.MaxIconLength} characters.");
    }

    private static void ValidatePosition(DesktopPosition? position, string path, int depth, LayoutValidationResult result)
    {
        if (position is { } value &&
            (depth != 1 || value.Col is < 0 or > DesktopLimits.MaxGridColumn ||
             value.Row is < 0 or > DesktopLimits.MaxGridRow))
            result.Error("invalid_position", $"{path}.position", "A desktop position must be on the page grid.");
    }

    private static void ValidateChildrenOwner(DesktopItem item, string path, LayoutValidationResult result)
    {
        if (item.Type != DesktopItemType.Folder && item.Children is not null)
            result.Error("children_on_non_folder", path, "Only folders may contain children.");
    }

    private static void ValidateMiniWidgetSize(DesktopItem item, string path, LayoutValidationResult result)
    {
        if (item.WidgetSize == WidgetSize.Mini &&
            item is not
            {
                Type: DesktopItemType.Widget,
                WidgetType: WidgetType.Calculator or WidgetType.Clock or WidgetType.Calendar or WidgetType.Countdown or WidgetType.Radio or WidgetType.Music
            })
            result.Error("invalid_widget_size", $"{path}.widgetSize", "'mini' is reserved for calculator, clock, calendar, countdown, radio and music widgets.");
    }

    private static void ValidateItemType(DesktopItem item, string path, int depth, Dictionary<string, string> seenIds, LayoutValidationResult result, ref int itemCount)
    {
        switch (item.Type)
        {
            case DesktopItemType.Link:
            case DesktopItemType.App:
                ValidateNavigableItem(item, path, result);
                break;

            case DesktopItemType.Folder:
                ValidateFolder(item, path, depth, seenIds, result, ref itemCount);
                break;

            case DesktopItemType.Widget:
                ValidateWidget(item, path, result);
                break;

            default:
                result.Error("unknown_type", path, $"Unknown item type '{item.Type}'.");
                break;
        }
    }

    private static void ValidateNavigableItem(DesktopItem item, string path, LayoutValidationResult result)
    {
        if (item is { Type: DesktopItemType.Link, Url: null })
            result.Error("link_without_url", path, "Link item must have a url.");
        else if (item.Url is not null && !LinkUrlPolicy.IsAllowed(item.Url, out var reason))
            result.Error("unsafe_url", $"{path}.url", reason ?? "URL is not allowed.");
    }

    private static void ValidateFolder(
        DesktopItem item,
        string path,
        int depth,
        Dictionary<string, string> seenIds,
        LayoutValidationResult result,
        ref int itemCount)
    {
        if (item.Url is not null)
            result.Warn("url_on_folder", path, "Folders do not navigate; the url will be ignored.");

        if (depth >= DesktopLimits.MaxFolderDepth && item.Children is { Count: > 0 })
        {
            result.Error("folder_too_deep", path, $"Folder nesting exceeds the maximum depth of {DesktopLimits.MaxFolderDepth}.");
            return;
        }

        if (item.Children is null)
            return;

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
    }

    private static void ValidateWidget(DesktopItem item, string path, LayoutValidationResult result)
    {
        if (item.WidgetType is null)
        {
            result.Error("widget_without_type", path, "Widget item must declare widgetType.");
            return;
        }

        ValidateWidgetBasics(item, path, result);
        if (item is { WidgetType: WidgetType.Camera, WidgetSize: not (null or WidgetSize.Medium or WidgetSize.Large) })
            result.Error("invalid_widget_size", $"{path}.widgetSize", "Camera requires a medium or large widget.");
        if (item is { WidgetType: WidgetType.BooksContinue, WidgetSize: not (null or WidgetSize.Medium) })
            result.Error("invalid_widget_size", $"{path}.widgetSize", "Continue reading requires a medium widget.");
        ValidateStickyNote(item, path, result);
        ValidateCalendarWidget(item, path, result);
        if (item.WidgetType == WidgetType.Poetry)
        {
            if (item.WidgetSize is not (null or WidgetSize.Medium or WidgetSize.Large))
                result.Error("invalid_widget_size", $"{path}.widgetSize", "Poetry requires a medium or large widget.");
            if (item.WidgetConfig is PoetryWidgetConfig poem)
            {
                if (poem.Variant is not ("plain" or "vertical"))
                    result.Error("invalid_widget_config", $"{path}.widgetConfig.variant", "Invalid poetry style.");
                if (poem.Refresh is not ("period" or "daily" or "hourly" or "manual"))
                    result.Error("invalid_widget_config", $"{path}.widgetConfig.refresh", "Invalid poetry refresh interval.");
            }
        }

        if (item.WidgetType == WidgetType.WoodenFish)
        {
            if (item.WidgetSize is not (null or WidgetSize.Medium))
                result.Error("invalid_widget_size", $"{path}.widgetSize", "Wooden fish requires a medium widget.");
            if (item.WidgetConfig is WoodenFishWidgetConfig fish)
            {
                if (fish.Tone is not ("classic" or "soft"))
                    result.Error("invalid_widget_config", $"{path}.widgetConfig.tone", "Invalid wooden fish tone.");
                if (fish.Feedback is not ("merit" or "plus" or "off"))
                    result.Error("invalid_widget_config", $"{path}.widgetConfig.feedback", "Invalid wooden fish feedback.");
            }
        }

        ValidateMediaWidget(item, path, result);
        ValidateWeatherWidget(item, path, result);
        ValidateWidgetConfigType(item, path, result);
    }

    private static void ValidateWidgetBasics(DesktopItem item, string path, LayoutValidationResult result)
    {
        if (item.WidgetSize is null)
            result.Warn("widget_without_size", path, "Widget has no size; 'medium' will be assumed.");

        if (item.WidgetOpacity is { } opacity and (< DesktopLimits.MinWidgetOpacity or > DesktopLimits.MaxWidgetOpacity))
            result.Error("opacity_out_of_range", $"{path}.widgetOpacity", $"Opacity {opacity} is outside {DesktopLimits.MinWidgetOpacity}–{DesktopLimits.MaxWidgetOpacity}.");

        if (item.Url is not null)
            result.Warn("url_on_widget", path, "Widgets do not navigate; the url will be ignored.");
    }

    private static void ValidateStickyNote(DesktopItem item, string path, LayoutValidationResult result)
    {
        if (item.WidgetType != WidgetType.StickyNote)
            return;

        if (item.WidgetSize is not (null or WidgetSize.Small or WidgetSize.Medium or WidgetSize.Large))
            result.Error("sticky_note_size_invalid", $"{path}.widgetSize", "Invalid sticky note size.");

        if (item.WidgetConfig is not StickyNoteWidgetConfig sticky || sticky.Mode is not "single")
            result.Error("sticky_note_mode_invalid", $"{path}.widgetConfig.mode", "Invalid sticky note mode.");
        else if (!Guid.TryParseExact(sticky.NoteId, "D", out var id) || sticky.NoteId != id.ToString("D"))
            result.Error("sticky_note_id_invalid", $"{path}.widgetConfig.noteId", "A sticky note requires a valid note id.");
    }

    private static void ValidateCalendarWidget(DesktopItem item, string path, LayoutValidationResult result)
    {
        if (item.WidgetConfig is CalendarWidgetConfig { Variant: not ("date" or "month") })
            result.Error("calendar_variant_invalid", $"{path}.widgetConfig.variant", "Invalid calendar variant.");
    }

    private static void ValidateMediaWidget(DesktopItem item, string path, LayoutValidationResult result)
    {
        if (item.WidgetType is not (WidgetType.Music or WidgetType.Radio))
            return;

        // Accept legacy sizes from existing clients and backups. MeowvOS expands it during layout restore.
        if (item.WidgetSize is not (null or WidgetSize.Mini or WidgetSize.Small or WidgetSize.Medium or WidgetSize.Large))
            result.Error("invalid_widget_size", $"{path}.widgetSize", "Invalid media widget size.");

        if (item.WidgetConfig is MusicWidgetConfig { Variant: not ("artwork" or "vinyl" or "daily") } or
                RadioWidgetConfig { Variant: not ("artwork" or "waveform") } ||
            item is { WidgetConfig: MusicWidgetConfig { Variant: "daily" }, WidgetSize: not (null or WidgetSize.Medium) })
            result.Error("media_variant_invalid", $"{path}.widgetConfig.variant", "Invalid media widget variant.");
    }

    private static void ValidateWeatherWidget(DesktopItem item, string path, LayoutValidationResult result)
    {
        if (item.WidgetConfig is not WeatherWidgetConfig weather)
            return;

        if (weather.LocationMode is not (null or "auto" or "manual"))
            result.Error("weather_location_mode_invalid", $"{path}.widgetConfig.locationMode", "Invalid weather location mode.");

        if (weather.Location is { } location)
        {
            if (!IsValidWeatherLocation(location))
                result.Error("weather_location_invalid", $"{path}.widgetConfig.location", "Invalid weather location.");
        }
        else if (weather.LocationMode == "manual")
        {
            result.Error("weather_location_missing", $"{path}.widgetConfig.location", "Manual weather needs a selected location.");
        }
    }

    private static bool IsValidWeatherLocation(WeatherLocationOption location)
    {
        return location.Id > 0 &&
               !string.IsNullOrWhiteSpace(location.Name) &&
               location.Name.Length <= 120 &&
               !location.Name.Any(char.IsControl) &&
               double.IsFinite(location.Latitude) &&
               location.Latitude is >= -90 and <= 90 &&
               double.IsFinite(location.Longitude) &&
               location.Longitude is >= -180 and <= 180 &&
               (location.CountryCode is not { } code || (code.Length == 2 && code.All(char.IsAsciiLetter)));
    }

    private static void ValidateWidgetConfigType(DesktopItem item, string path, LayoutValidationResult result)
    {
        if (item.WidgetConfig is not null && item.WidgetConfig.Type != item.WidgetType)
            result.Error("widget_config_mismatch", $"{path}.widgetConfig",
                $"widgetConfig type '{item.WidgetConfig.Type}' does not match widgetType '{item.WidgetType}'.");
    }
}