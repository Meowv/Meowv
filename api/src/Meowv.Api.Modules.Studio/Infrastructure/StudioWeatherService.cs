using System.Collections.Concurrent;
using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioWeatherService(IHttpClientFactory clients, IStudioClock clock, StudioWeatherLocation locations) : IDisposable
{
    internal const string ClientName = "studio-weather";
    private static readonly TimeSpan FreshFor = TimeSpan.FromMinutes(30);
    private static readonly TimeSpan KeepFor = TimeSpan.FromHours(6);
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 256 });
    private readonly ConcurrentDictionary<(string City, string CountryCode, string Language), Lazy<Task<StudioWeatherResponse?>>> pending = new();

    public void Dispose()
    {
        cache.Dispose();
    }

    public Task<StudioWeatherResponse?> GetAsync(string city, string language, CancellationToken cancellationToken)
    {
        return GetAsync(city, "", language, cancellationToken);
    }

    public async Task<StudioWeatherResponse?> GetAutomaticAsync(IPAddress? address, string language, CancellationToken cancellationToken)
    {
        if (locations.Find(address) is { } location)
        {
            try
            {
                var reading = await GetAsync(location.City, location.CountryCode, language, cancellationToken);
                if (reading is not null) return reading;
            }
            catch (Exception exception) when (!cancellationToken.IsCancellationRequested &&
                                              (exception is HttpRequestException or IOException or JsonException or OperationCanceledException))
            {
                // An approximate location may fail geocoding or forecasting. Try the default city.
            }
        }

        return await GetAsync("", "", language, cancellationToken);
    }

    private async Task<StudioWeatherResponse?> GetAsync(string city, string countryCode, string language, CancellationToken cancellationToken)
    {
        var key = (City: city.ToUpperInvariant(), CountryCode: countryCode, Language: language);
        if (GetCache(key) is { } entry && entry.FreshUntil > clock.UtcNow) return entry.Reading;

        var lookup = pending.GetOrAdd(key, _ => new Lazy<Task<StudioWeatherResponse?>>(() => RefreshAsync(key, city)));
        return await lookup.Value.WaitAsync(cancellationToken);
    }

    private CacheEntry? GetCache((string City, string CountryCode, string Language) key)
    {
        return cache.Get<CacheEntry>(key);
    }

    private async Task<StudioWeatherResponse?> RefreshAsync((string City, string CountryCode, string Language) key, string city)
    {
        try
        {
            var previous = GetCache(key);
            if (previous is not null && previous.FreshUntil > clock.UtcNow) return previous.Reading;

            try
            {
                // Requests sharing a lookup can cancel independently of each other.
                using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(8));
                using var client = clients.CreateClient(ClientName);
                var location = city.Length == 0
                    ? (30.58333, 114.26667, key.Language == "zh" ? "武汉" : "Wuhan")
                    : await FindCityAsync(client, city, key.CountryCode, key.Language, deadline.Token);
                var reading = location is { } coordinates
                    ? await FetchForecastAsync(client, coordinates, key.Language, deadline.Token)
                    : null;

                cache.Set(key, new CacheEntry(reading, clock.UtcNow + FreshFor), new MemoryCacheEntryOptions
                {
                    Size = 1,
                    AbsoluteExpirationRelativeToNow = reading is null ? FreshFor : KeepFor
                });
                return reading;
            }
            catch (Exception exception) when (previous?.Reading is not null &&
                                              exception is HttpRequestException or IOException or JsonException or OperationCanceledException)
            {
                return previous.Reading with { Stale = true };
            }
        }
        finally
        {
            pending.TryRemove(key, out _);
        }
    }

    private static async Task<(double Latitude, double Longitude, string Name)?> FindCityAsync(HttpClient client,
        string city, string countryCode, string language, CancellationToken cancellationToken)
    {
        var url = $"https://geocoding-api.open-meteo.com/v1/search?name={Uri.EscapeDataString(city)}&count=1&language={language}";
        if (countryCode.Length > 0) url += $"&countryCode={countryCode}";
        using var document = await GetJsonAsync(client, url, cancellationToken);
        var results = Property(document.RootElement, "results");
        // An empty search is returned without a results array.
        if (results.ValueKind == JsonValueKind.Undefined || (results.ValueKind == JsonValueKind.Array && results.GetArrayLength() == 0))
            return null;
        if (results.ValueKind != JsonValueKind.Array) throw new JsonException("Invalid weather locations.");
        var first = results[0];
        if (Number(first, "latitude") is not double latitude || latitude is < -90 or > 90 ||
            Number(first, "longitude") is not double longitude || longitude is < -180 or > 180)
            throw new JsonException("Invalid weather location.");

        var nameField = Property(first, "name");
        var name = nameField.ValueKind == JsonValueKind.String ? nameField.GetString() : null;
        return (latitude, longitude, string.IsNullOrWhiteSpace(name) ? city : name);
    }

    private static async Task<StudioWeatherResponse> FetchForecastAsync(HttpClient client,
        (double Latitude, double Longitude, string Name) location, string language, CancellationToken cancellationToken)
    {
        var query = FormattableString.Invariant($"latitude={location.Latitude}&longitude={location.Longitude}");
        var url = $"https://api.open-meteo.com/v1/forecast?{query}" +
                  "&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day" +
                  "&daily=temperature_2m_min,temperature_2m_max&forecast_days=1&timezone=auto&timeformat=unixtime&wind_speed_unit=ms";
        using var document = await GetJsonAsync(client, url, cancellationToken);
        var current = Property(document.RootElement, "current");
        var time = Property(current, "time");
        var code = Property(current, "weather_code");
        if (Number(current, "temperature_2m") is not { } temperature ||
            time.ValueKind != JsonValueKind.Number || !time.TryGetInt64(out var unixSeconds) || unixSeconds <= 0 ||
            unixSeconds > DateTimeOffset.MaxValue.ToUnixTimeSeconds() ||
            code.ValueKind != JsonValueKind.Number || !code.TryGetInt32(out var weatherCode))
            throw new JsonException("Current weather contains no usable reading.");

        var (icon, condition) = StudioWeatherConditions.Describe(weatherCode, Number(current, "is_day") == 1, language);
        var daily = Property(document.RootElement, "daily");
        return new StudioWeatherResponse(location.Name, temperature, "C", condition, icon,
            Number(current, "relative_humidity_2m"), Number(current, "wind_speed_10m"),
            Number(current, "apparent_temperature"), DailyTemperature(daily, "temperature_2m_min"),
            DailyTemperature(daily, "temperature_2m_max"), unixSeconds * 1000, false);
    }

    private static async Task<JsonDocument> GetJsonAsync(HttpClient client, string url, CancellationToken cancellationToken)
    {
        using var response = await client.GetAsync(url, cancellationToken);
        response.EnsureSuccessStatusCode();
        await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
        var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
        if (document.RootElement.ValueKind == JsonValueKind.Object && Property(document.RootElement, "error").ValueKind != JsonValueKind.True)
            return document;

        document.Dispose();
        throw new JsonException("Invalid response from the weather provider.");
    }

    private static JsonElement Property(JsonElement parent, string name)
    {
        return parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var value) ? value : default;
    }

    private static double? Number(JsonElement parent, string name)
    {
        return Number(Property(parent, name));
    }

    private static double? Number(JsonElement value)
    {
        return value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var number) && double.IsFinite(number)
            ? number
            : null;
    }

    private static double? DailyTemperature(JsonElement daily, string name)
    {
        var temperatures = Property(daily, name);
        return temperatures.ValueKind == JsonValueKind.Array && temperatures.GetArrayLength() > 0 ? Number(temperatures[0]) : null;
    }

    private sealed record CacheEntry(StudioWeatherResponse? Reading, DateTimeOffset FreshUntil);
}
