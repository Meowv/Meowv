using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioWeatherService(IHttpClientFactory clients, IStudioClock clock, StudioWeatherLocation locations) : IDisposable
{
    internal const string ClientName = "studio-weather";
    private static readonly TimeSpan FreshFor = TimeSpan.FromMinutes(30);
    private static readonly TimeSpan KeepFor = TimeSpan.FromHours(6);
    private readonly MemoryCache airCache = new(new MemoryCacheOptions { SizeLimit = 256 });
    private readonly ConcurrentDictionary<(double Latitude, double Longitude), Lazy<Task<StudioWeatherAirQualityResponse?>>> airPending = new();
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 256 });
    private readonly ConcurrentDictionary<(string City, string CountryCode, string Language, ForecastLocation? Coordinates), Lazy<Task<StudioWeatherResponse?>>> pending = new();

    public void Dispose()
    {
        cache.Dispose();
        airCache.Dispose();
    }

    public Task<StudioWeatherResponse?> GetAsync(string city, string language, CancellationToken cancellationToken)
    {
        return GetWithAirAsync(city, "", language, "manual", cancellationToken);
    }

    public Task<StudioWeatherResponse?> GetCoordinatesAsync(double latitude, double longitude,
        string name, string? countryCode, string language, CancellationToken cancellationToken)
    {
        return GetWithAirAsync("", "", language, "manual", cancellationToken,
            new ForecastLocation(latitude, longitude, name, countryCode));
    }

    public async Task<IReadOnlyList<WeatherLocationOption>> SearchAsync(string query, string language,
        CancellationToken cancellationToken)
    {
        using var client = clients.CreateClient(ClientName);
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        deadline.CancelAfter(TimeSpan.FromSeconds(8));
        using var document = await GetJsonAsync(client, GeocodingUrl(query, "", language, 10), deadline.Token);
        var results = GeocodingResults(document);
        if (results.ValueKind == JsonValueKind.Undefined) return [];

        var items = new List<WeatherLocationOption>();
        foreach (var row in results.EnumerateArray().Take(10))
        {
            var name = Text(row, "name");
            var id = Integer(Property(row, "id"));
            if (id is not > 0 || string.IsNullOrWhiteSpace(name) || name.Length > 120 || name.Any(char.IsControl))
                throw new JsonException("Invalid weather location.");
            var location = ReadCoordinates(row, name);
            items.Add(new WeatherLocationOption(id.Value, name, location.Latitude, location.Longitude,
                Text(row, "admin1"), Text(row, "admin2"), Text(row, "country"), location.CountryCode, Text(row, "timezone")));
        }
        return items;
    }

    public async Task<StudioWeatherResponse?> GetAutomaticAsync(IPAddress? address, string language, CancellationToken cancellationToken)
    {
        if (locations.Find(address) is { } location)
            try
            {
                var reading = await GetWithAirAsync(location.City, location.CountryCode, language, "ip", cancellationToken);
                if (reading is not null) return reading;
            }
            catch (Exception exception) when (!cancellationToken.IsCancellationRequested &&
                                              exception is HttpRequestException or IOException or JsonException or OperationCanceledException)
            {
                // An approximate location may fail geocoding or forecasting. Try the default city.
            }

        return await GetWithAirAsync("", "", language, "fallback", cancellationToken);
    }

    private async Task<StudioWeatherResponse?> GetWithAirAsync(string city, string countryCode, string language, string source, CancellationToken cancellationToken, ForecastLocation? coordinates = null)
    {
        var reading = await GetAsync(city, countryCode, language, cancellationToken, coordinates);
        if (reading is null || reading.Location is not { } location) return reading;
        var key = (location.Latitude, location.Longitude);
        var air = airCache.Get<AirCacheEntry>(key);
        var quality = air is not null && air.FreshUntil > clock.UtcNow
            ? air.Reading
            : await airPending.GetOrAdd(key, _ => new Lazy<Task<StudioWeatherAirQualityResponse?>>(() => RefreshAirAsync(key))).Value.WaitAsync(cancellationToken);
        return reading with { Location = location with { Source = source }, AirQuality = quality };
    }

    private async Task<StudioWeatherAirQualityResponse?> RefreshAirAsync((double Latitude, double Longitude) key)
    {
        try
        {
            var previous = airCache.Get<AirCacheEntry>(key);
            if (previous is not null && previous.FreshUntil > clock.UtcNow) return previous.Reading;
            var now = clock.UtcNow;
            try
            {
                using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(3));
                using var client = clients.CreateClient(ClientName);
                var query = CoordinateQuery(key.Latitude, key.Longitude);
                using var document = await GetJsonAsync(client,
                    $"https://air-quality-api.open-meteo.com/v1/air-quality?{query}&timezone=auto&timeformat=unixtime&current=us_aqi,pm2_5,pm10",
                    timeout.Token);
                var current = Property(document.RootElement, "current");
                if (Number(current, "us_aqi") is not { } aqi || aqi < 0 ||
                    UnixMilliseconds(Property(current, "time")) is not { } updatedAt)
                    throw new JsonException("Air quality contains no usable reading.");
                var reading = new StudioWeatherAirQualityResponse(aqi, "US",
                    Number(current, "pm2_5"), Number(current, "pm10"), updatedAt, false);
                Save(reading, now.AddHours(1), now + KeepFor);
                return reading;
            }
            catch (Exception exception) when (exception is HttpRequestException or IOException or JsonException or OperationCanceledException)
            {
                var retryAt = now.AddMinutes(5);
                var stale = previous is { Reading: { } last } && previous.ExpiresAt > now
                    ? last with { Stale = true }
                    : null;
                var expiresAt = stale is null ? retryAt : previous!.ExpiresAt;
                Save(stale, retryAt < expiresAt ? retryAt : expiresAt, expiresAt);
                return stale;
            }

            void Save(StudioWeatherAirQualityResponse? reading, DateTimeOffset freshUntil, DateTimeOffset expiresAt)
            {
                airCache.Set(key, new AirCacheEntry(reading, freshUntil, expiresAt), new MemoryCacheEntryOptions
                {
                    Size = 1,
                    AbsoluteExpirationRelativeToNow = expiresAt - now
                });
            }
        }
        finally
        {
            airPending.TryRemove(key, out _);
        }
    }

    private async Task<StudioWeatherResponse?> GetAsync(string city, string countryCode, string language, CancellationToken cancellationToken, ForecastLocation? coordinates)
    {
        var key = (City: city.ToUpperInvariant(), CountryCode: countryCode, Language: language, Coordinates: coordinates);
        if (GetCache(key) is { } entry && entry.FreshUntil > clock.UtcNow) return entry.Reading;

        var lookup = pending.GetOrAdd(key, _ => new Lazy<Task<StudioWeatherResponse?>>(() => RefreshAsync(key, city)));
        return await lookup.Value.WaitAsync(cancellationToken);
    }

    private CacheEntry? GetCache((string City, string CountryCode, string Language, ForecastLocation? Coordinates) key)
    {
        return cache.Get<CacheEntry>(key);
    }

    private async Task<StudioWeatherResponse?> RefreshAsync((string City, string CountryCode, string Language, ForecastLocation? Coordinates) key, string city)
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
                var location = key.Coordinates ?? (city.Length == 0
                    ? new ForecastLocation(30.58333, 114.26667, key.Language == "zh" ? "武汉" : "Wuhan", "CN")
                    : await FindCityAsync(client, city, key.CountryCode, key.Language, deadline.Token));
                var reading = location is { } selected
                    ? await FetchForecastAsync(client, selected, key.Language, deadline.Token)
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

    private static async Task<ForecastLocation?> FindCityAsync(HttpClient client,
        string city, string countryCode, string language, CancellationToken cancellationToken)
    {
        using var document = await GetJsonAsync(client, GeocodingUrl(city, countryCode, language, 1), cancellationToken);
        var results = GeocodingResults(document);
        if (results.ValueKind == JsonValueKind.Undefined || results.GetArrayLength() == 0) return null;
        var first = results[0];
        var name = Text(first, "name");
        return ReadCoordinates(first, string.IsNullOrWhiteSpace(name) ? city : name);
    }

    private static string GeocodingUrl(string city, string countryCode, string language, int count)
    {
        var url = $"https://geocoding-api.open-meteo.com/v1/search?name={Uri.EscapeDataString(city)}&count={count}&language={language}";
        return countryCode.Length == 0 ? url : url + $"&countryCode={Uri.EscapeDataString(countryCode)}";
    }

    private static JsonElement GeocodingResults(JsonDocument document)
    {
        var results = Property(document.RootElement, "results");
        // The provider can omit the array when no location matches.
        if (results.ValueKind is JsonValueKind.Undefined or JsonValueKind.Array) return results;
        throw new JsonException("Invalid weather locations.");
    }

    private static ForecastLocation ReadCoordinates(JsonElement row, string name)
    {
        if (Number(row, "latitude") is not { } latitude || latitude is < -90 or > 90 ||
            Number(row, "longitude") is not { } longitude || longitude is < -180 or > 180)
            throw new JsonException("Invalid weather location.");
        return new ForecastLocation(latitude, longitude, name, Text(row, "country_code"));
    }

    private async Task<StudioWeatherResponse> FetchForecastAsync(HttpClient client,
        ForecastLocation location, string language, CancellationToken cancellationToken)
    {
        var query = CoordinateQuery(location.Latitude, location.Longitude);
        var url = $"https://api.open-meteo.com/v1/forecast?{query}" +
                  "&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,wind_direction_10m,is_day,precipitation,wind_gusts_10m,surface_pressure,pressure_msl,visibility,dew_point_2m,cloud_cover" +
                  "&hourly=temperature_2m,weather_code,is_day,precipitation_probability,precipitation,uv_index,wind_speed_10m,wind_direction_10m,wind_gusts_10m,relative_humidity_2m,apparent_temperature" +
                  "&daily=weather_code,temperature_2m_min,temperature_2m_max,precipitation_probability_max,precipitation_sum,sunrise,sunset,uv_index_max,wind_speed_10m_max,wind_gusts_10m_max,moonrise,moonset,moon_phase" +
                  "&forecast_days=10&timezone=auto&timeformat=unixtime&temperature_unit=celsius&wind_speed_unit=ms&precipitation_unit=mm";
        using var document = await GetJsonAsync(client, url, cancellationToken);
        var root = document.RootElement;
        var current = Property(root, "current");
        if (Number(current, "temperature_2m") is not { } temperature ||
            UnixMilliseconds(Property(current, "time")) is not { } updatedAt ||
            Integer(Property(current, "weather_code")) is not { } weatherCode)
            throw new JsonException("Current weather contains no usable reading.");

        var isDay = Daylight(Property(current, "is_day"));
        var (icon, condition) = StudioWeatherConditions.Describe(weatherCode, isDay ?? true, language);
        var timezone = Text(root, "timezone") ?? "UTC";
        var offset = Integer(Property(root, "utc_offset_seconds")) is { } seconds && seconds is >= -86400 and <= 86400
            ? seconds
            : 0;
        var daily = Property(root, "daily");
        return new StudioWeatherResponse(location.Name, temperature, "C", condition, icon,
            Number(current, "relative_humidity_2m"), Number(current, "wind_speed_10m"),
            Number(current, "apparent_temperature"), Number(At(daily, "temperature_2m_min", 0)),
            Number(At(daily, "temperature_2m_max", 0)), updatedAt, false)
        {
            WeatherCode = weatherCode,
            IsDay = isDay,
            WindDirection = Number(current, "wind_direction_10m"),
            Precipitation = Number(current, "precipitation"),
            WindGusts = Number(current, "wind_gusts_10m"),
            SurfacePressure = Number(current, "surface_pressure"),
            SeaLevelPressure = Number(current, "pressure_msl"),
            Visibility = Number(current, "visibility"),
            DewPoint = Number(current, "dew_point_2m"),
            CloudCover = Number(current, "cloud_cover"),
            FetchedAt = clock.UtcNow.ToUnixTimeMilliseconds(),
            Location = new StudioWeatherLocationResponse(location.Name, location.Latitude, location.Longitude,
                location.CountryCode, timezone, offset, "manual"),
            Hourly = ParseHourly(Property(root, "hourly")),
            Daily = ParseDaily(daily, offset)
        };
    }

    private static IReadOnlyList<StudioWeatherHourlyResponse> ParseHourly(JsonElement hourly)
    {
        var readings = new List<StudioWeatherHourlyResponse>();
        var times = Property(hourly, "time");
        if (times.ValueKind != JsonValueKind.Array) return readings;

        for (var index = 0; index < Math.Min(times.GetArrayLength(), 240); index++)
        {
            if (UnixMilliseconds(times[index]) is not { } time) continue;
            readings.Add(new StudioWeatherHourlyResponse(time, Number(At(hourly, "temperature_2m", index)),
                Integer(At(hourly, "weather_code", index)), Daylight(At(hourly, "is_day", index)),
                Number(At(hourly, "precipitation_probability", index)), Number(At(hourly, "precipitation", index)),
                Number(At(hourly, "uv_index", index)))
            {
                WindSpeed = Number(At(hourly, "wind_speed_10m", index)),
                WindDirection = Number(At(hourly, "wind_direction_10m", index)),
                WindGusts = Number(At(hourly, "wind_gusts_10m", index)),
                Humidity = Number(At(hourly, "relative_humidity_2m", index)),
                FeelsLike = Number(At(hourly, "apparent_temperature", index))
            });
        }

        return readings;
    }

    private static IReadOnlyList<StudioWeatherDailyResponse> ParseDaily(JsonElement daily, int offset)
    {
        var readings = new List<StudioWeatherDailyResponse>();
        var times = Property(daily, "time");
        if (times.ValueKind != JsonValueKind.Array) return readings;

        for (var index = 0; index < Math.Min(times.GetArrayLength(), 10); index++)
        {
            if (UnixMilliseconds(times[index]) is not { } time) continue;
            // Daily buckets use the fixed offset supplied by Open-Meteo.
            var milliseconds = time + offset * 1000L;
            if (milliseconds < 0 || milliseconds > DateTimeOffset.MaxValue.ToUnixTimeMilliseconds()) continue;
            var date = DateTimeOffset.FromUnixTimeMilliseconds(milliseconds).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
            readings.Add(new StudioWeatherDailyResponse(date, Integer(At(daily, "weather_code", index)),
                Number(At(daily, "temperature_2m_min", index)), Number(At(daily, "temperature_2m_max", index)),
                Number(At(daily, "precipitation_probability_max", index)), Number(At(daily, "precipitation_sum", index)),
                UnixMilliseconds(At(daily, "sunrise", index)), UnixMilliseconds(At(daily, "sunset", index)),
                Number(At(daily, "uv_index_max", index)))
            {
                WindSpeedMax = Number(At(daily, "wind_speed_10m_max", index)),
                WindGustsMax = Number(At(daily, "wind_gusts_10m_max", index)),
                Moonrise = UnixMilliseconds(At(daily, "moonrise", index)),
                Moonset = UnixMilliseconds(At(daily, "moonset", index)),
                MoonPhase = Number(At(daily, "moon_phase", index)) is double phase && phase is >= 0 and <= 1 ? phase : null
            });
        }

        return readings;
    }

    private static string CoordinateQuery(double latitude, double longitude)
    {
        return FormattableString.Invariant($"latitude={latitude}&longitude={longitude}");
    }

    private static string? Text(JsonElement parent, string name)
    {
        var value = Property(parent, name);
        return value.ValueKind == JsonValueKind.String ? value.GetString() : null;
    }

    private static JsonElement At(JsonElement parent, string name, int index)
    {
        var array = Property(parent, name);
        return array.ValueKind == JsonValueKind.Array && index < array.GetArrayLength() ? array[index] : default;
    }

    private static int? Integer(JsonElement value)
    {
        return value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number) ? number : null;
    }

    private static bool? Daylight(JsonElement value)
    {
        return Integer(value) switch { 0 => false, 1 => true, _ => null };
    }

    private static long? UnixMilliseconds(JsonElement value)
    {
        return value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var seconds) &&
               seconds > 0 && seconds <= DateTimeOffset.MaxValue.ToUnixTimeSeconds()
            ? seconds * 1000
            : null;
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

    private sealed record ForecastLocation(double Latitude, double Longitude, string Name, string? CountryCode);

    private sealed record CacheEntry(StudioWeatherResponse? Reading, DateTimeOffset FreshUntil);

    private sealed record AirCacheEntry(StudioWeatherAirQualityResponse? Reading, DateTimeOffset FreshUntil, DateTimeOffset ExpiresAt);
}