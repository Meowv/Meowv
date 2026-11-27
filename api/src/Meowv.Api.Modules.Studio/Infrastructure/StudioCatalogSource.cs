using System.Text.Json;
using System.Security.Cryptography;

namespace Meowv.Api.Modules.Studio.Infrastructure;

internal sealed partial class StudioCatalogSource : IStudioCatalogSource
{
    private readonly Lock sync = new();
    private readonly string path;
    private readonly IStudioClock clock;
    private readonly ILogger<StudioCatalogSource> logger;
    private StudioPresetCategory[] categories;
    private DateTimeOffset nextCheck = DateTimeOffset.MinValue;
    private string? lastHash;
    private bool readFailureLogged;

    public StudioCatalogSource(ApiPaths paths, IStudioClock clock, ILogger<StudioCatalogSource> logger)
    {
        this.clock = clock;
        this.logger = logger;
        path = paths.Resolve("data/studio/preset-catalog.json");
        var seed = LoadSeed();
        categories = Parse(seed);
        try
        {
            InitializeFile(seed);
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            LogInitializeFailed(exception);
        }
    }

    public StudioPresetCategory[] GetCategories()
    {
        lock (sync)
        {
            if (clock.UtcNow < nextCheck) return categories;
            nextCheck = clock.UtcNow.AddSeconds(2);
            try
            {
                using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                var length = stream.Length;
                if (length > 32 * 1024 * 1024) throw new InvalidDataException("Studio catalog is too large.");
                var bytes = new byte[(int)length];
                stream.ReadExactly(bytes);
                var hash = Convert.ToHexString(SHA256.HashData(bytes));
                readFailureLogged = false;
                if (hash == lastHash) return categories;
                lastHash = hash;
                // Validate a complete replacement before publishing it to readers.
                // An invalid update leaves the previous usable snapshot in memory.
                categories = Parse(bytes);
                LogReloaded(categories.Length);
            }
            catch (Exception exception) when (exception is IOException or UnauthorizedAccessException or JsonException)
            {
                if (!readFailureLogged) LogReloadFailed(exception);
                readFailureLogged = true;
            }
            return categories;
        }
    }

    private void InitializeFile(byte[] seed)
    {
        if (File.Exists(path)) return;
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temporary = $"{path}.{Guid.NewGuid():N}.tmp";
        try
        {
            File.WriteAllBytes(temporary, seed);
            try
            {
                File.Move(temporary, path);
            }
            catch (IOException) when (File.Exists(path))
            {
                // Another process initialized the file while this process wrote its seed.
            }
        }
        finally
        {
            File.Delete(temporary);
        }
    }

    private static byte[] LoadSeed()
    {
        using var stream = typeof(StudioCatalogSource).Assembly.GetManifestResourceStream(
            "Meowv.Api.Modules.Studio.Infrastructure.Catalog.preset-catalog.json")
            ?? throw new InvalidOperationException("Studio 目录资源缺失。");
        using var bytes = new MemoryStream();
        stream.CopyTo(bytes);
        return bytes.ToArray();
    }

    private static StudioPresetCategory[] Parse(byte[] bytes)
    {
        using var document = JsonDocument.Parse(bytes);
        // Existing runtime files may still use the original categories wrapper.
        var categories = document.RootElement.ValueKind switch
        {
            JsonValueKind.Array => document.RootElement.Deserialize(StudioJsonContext.Default.StudioPresetCategoryArray),
            JsonValueKind.Object => document.RootElement.Deserialize(StudioJsonContext.Default.StudioCatalogDocument)?.Categories,
            _ => null
        };
        if (categories is null) throw new JsonException("Studio catalog categories are required.");
        var categoryIds = new HashSet<Guid>();
        var siteIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var category in categories)
        {
            if (category is null || !Guid.TryParse(category.Id, out var id) || !categoryIds.Add(id) ||
                string.IsNullOrWhiteSpace(category.Name) || category.Icon is null || category.Sites is null)
                throw new JsonException("Studio catalog category is invalid or duplicated.");
            foreach (var site in category.Sites)
            {
                if (site is null || string.IsNullOrWhiteSpace(site.Id) || !siteIds.Add(site.Id) ||
                    string.IsNullOrWhiteSpace(site.Title) || !StudioLinkUrlPolicy.IsAllowed(site.Url) ||
                    site.Icon is null || site.Description is null)
                    throw new JsonException("Studio catalog site is invalid or duplicated.");
            }
        }
        return categories.OrderBy(category => category.SortOrder)
            .Select(category => category with
            {
                Id = Guid.Parse(category.Id).ToString("D"),
                Sites = category.Sites.OrderBy(site => site.SortOrder).ToArray()
            }).ToArray();
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not initialize the Studio catalog file. Using the embedded default.")]
    private partial void LogInitializeFailed(Exception exception);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not reload the Studio catalog file. Keeping the last usable catalog.")]
    private partial void LogReloadFailed(Exception exception);

    [LoggerMessage(Level = LogLevel.Information, Message = "Studio catalog reloaded with {CategoryCount} categories.")]
    private partial void LogReloaded(int categoryCount);
}
