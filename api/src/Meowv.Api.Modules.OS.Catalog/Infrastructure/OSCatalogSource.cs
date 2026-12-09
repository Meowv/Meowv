using System.Security.Cryptography;
using System.Text.Json;

namespace Meowv.Api.Modules.OS.Catalog.Infrastructure;

internal sealed partial class OSCatalogSource : IOSCatalogSource
{
    private readonly IOSClock clock;
    private readonly ILogger<OSCatalogSource> logger;
    private readonly string path;
    private readonly Lock sync = new();
    private OSPresetCategory[] categories;
    private string? lastHash;
    private DateTimeOffset nextCheck = DateTimeOffset.MinValue;
    private bool readFailureLogged;

    public OSCatalogSource(ApiPaths paths, IOSClock clock, ILogger<OSCatalogSource> logger)
    {
        this.clock = clock;
        this.logger = logger;
        path = paths.Resolve("data/meowvos/preset-catalog.json");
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

    public OSPresetCategory[] GetCategories()
    {
        lock (sync)
        {
            if (clock.UtcNow < nextCheck) return categories;
            nextCheck = clock.UtcNow.AddSeconds(2);
            try
            {
                using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                var length = stream.Length;
                if (length > 32 * 1024 * 1024) throw new JsonException("MeowvOS catalog is too large.");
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
        using var stream = typeof(OSCatalogSource).Assembly.GetManifestResourceStream(
                               "Meowv.Api.Modules.OS.Catalog.Infrastructure.preset-catalog.json")
                           ?? throw new InvalidOperationException("MeowvOS 目录资源缺失。");
        using var bytes = new MemoryStream();
        stream.CopyTo(bytes);
        return bytes.ToArray();
    }

    private static OSPresetCategory[] Parse(byte[] bytes)
    {
        using var document = JsonDocument.Parse(bytes);
        // Existing runtime files may still use the original categories wrapper.
        var categories = document.RootElement.ValueKind switch
        {
            JsonValueKind.Array => document.RootElement.Deserialize(CatalogJsonContext.Default.OSPresetCategoryArray),
            JsonValueKind.Object => document.RootElement.Deserialize(CatalogJsonContext.Default.OSCatalogDocument)?.Categories,
            _ => null
        };
        if (categories is null) throw new JsonException("MeowvOS catalog categories are required.");
        var categoryIds = new HashSet<Guid>();
        var siteIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var category in categories)
        {
            if (category is null || !Guid.TryParse(category.Id, out var id) || !categoryIds.Add(id) ||
                string.IsNullOrWhiteSpace(category.Name) || category.Icon is null || category.Sites is null)
                throw new JsonException("MeowvOS catalog category is invalid or duplicated.");
            foreach (var site in category.Sites)
                if (site is null || string.IsNullOrWhiteSpace(site.Id) || !siteIds.Add(site.Id) ||
                    string.IsNullOrWhiteSpace(site.Title) || !OSLinkUrlPolicy.IsAllowed(site.Url) ||
                    site.Icon is null || site.Description is null)
                    throw new JsonException("MeowvOS catalog site is invalid or duplicated.");
        }

        return categories.OrderBy(category => category.SortOrder)
            .Select(category => category with
            {
                Id = Guid.Parse(category.Id).ToString("D"),
                Sites = category.Sites.OrderBy(site => site.SortOrder).ToArray()
            }).ToArray();
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not initialize the MeowvOS catalog file. Using the embedded default.")]
    private partial void LogInitializeFailed(Exception exception);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Could not reload the MeowvOS catalog file. Keeping the last usable catalog.")]
    private partial void LogReloadFailed(Exception exception);

    [LoggerMessage(Level = LogLevel.Information, Message = "MeowvOS catalog reloaded with {CategoryCount} categories.")]
    private partial void LogReloaded(int categoryCount);
}