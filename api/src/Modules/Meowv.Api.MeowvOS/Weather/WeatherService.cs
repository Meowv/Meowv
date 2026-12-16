using System.Collections.Concurrent;
using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.MeowvOS.Weather;

internal sealed class WeatherService(OpenMeteoProvider provider, TimeProvider clock, WeatherLocation locations) : IDisposable
{
    private static readonly TimeSpan FreshFor = TimeSpan.FromMinutes(30);
    private static readonly TimeSpan KeepFor = TimeSpan.FromHours(6);
    private readonly MemoryCache airCache = new(new MemoryCacheOptions { SizeLimit = 256 });
    private readonly ConcurrentDictionary<(double Latitude, double Longitude), Lazy<Task<WeatherAirQualityResponse?>>> airPending = new();
    private readonly MemoryCache cache = new(new MemoryCacheOptions { SizeLimit = 256 });
    private readonly ConcurrentDictionary<(string City, string CountryCode, string Language, ForecastLocation? Coordinates), Lazy<Task<WeatherResponse?>>> pending = new();

    public void Dispose()
    {
        cache.Dispose();
        airCache.Dispose();
    }

    public Task<WeatherResponse?> GetAsync(string city, string language, CancellationToken cancellationToken)
    {
        return GetWithAirAsync(city, "", language, "manual", cancellationToken);
    }

    public Task<WeatherResponse?> GetCoordinatesAsync(double latitude, double longitude,
        string name, string? countryCode, string language, CancellationToken cancellationToken)
    {
        return GetWithAirAsync("", "", language, "manual", cancellationToken,
            new ForecastLocation(latitude, longitude, name, countryCode));
    }

    internal Task<IReadOnlyList<WeatherLocationOption>> SearchAsync(string query, string language, CancellationToken cancellationToken)
    {
        return provider.SearchAsync(query, language, cancellationToken);
    }

    public async Task<WeatherResponse?> GetAutomaticAsync(IPAddress? address, string language, CancellationToken cancellationToken)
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

    private async Task<WeatherResponse?> GetWithAirAsync(string city, string countryCode, string language, string source, CancellationToken cancellationToken, ForecastLocation? coordinates = null)
    {
        var reading = await GetAsync(city, countryCode, language, cancellationToken, coordinates);
        if (reading is null || reading.Location is not { } location) return reading;
        var key = (location.Latitude, location.Longitude);
        var air = airCache.Get<AirCacheEntry>(key);
        var quality = air is not null && air.FreshUntil > clock.GetUtcNow()
            ? air.Reading
            : await airPending.GetOrAdd(key, _ => new Lazy<Task<WeatherAirQualityResponse?>>(() => RefreshAirAsync(key))).Value.WaitAsync(cancellationToken);
        return reading with { Location = location with { Source = source }, AirQuality = quality };
    }

    private async Task<WeatherAirQualityResponse?> RefreshAirAsync((double Latitude, double Longitude) key)
    {
        try
        {
            var previous = airCache.Get<AirCacheEntry>(key);
            if (previous is not null && previous.FreshUntil > clock.GetUtcNow()) return previous.Reading;
            var now = clock.GetUtcNow();
            try
            {
                using var timeout = new CancellationTokenSource(provider.AirQualityTimeout);
                var reading = await provider.FetchAirAsync(key.Latitude, key.Longitude, timeout.Token);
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

            void Save(WeatherAirQualityResponse? reading, DateTimeOffset freshUntil, DateTimeOffset expiresAt)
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

    private async Task<WeatherResponse?> GetAsync(string city, string countryCode, string language, CancellationToken cancellationToken, ForecastLocation? coordinates)
    {
        var key = (City: city.ToUpperInvariant(), CountryCode: countryCode, Language: language, Coordinates: coordinates);
        if (GetCache(key) is { } entry && entry.FreshUntil > clock.GetUtcNow()) return entry.Reading;

        var lookup = pending.GetOrAdd(key, _ => new Lazy<Task<WeatherResponse?>>(() => RefreshAsync(key, city)));
        return await lookup.Value.WaitAsync(cancellationToken);
    }

    private CacheEntry? GetCache((string City, string CountryCode, string Language, ForecastLocation? Coordinates) key)
    {
        return cache.Get<CacheEntry>(key);
    }

    private async Task<WeatherResponse?> RefreshAsync((string City, string CountryCode, string Language, ForecastLocation? Coordinates) key, string city)
    {
        try
        {
            var previous = GetCache(key);
            if (previous is not null && previous.FreshUntil > clock.GetUtcNow()) return previous.Reading;

            try
            {
                // Requests sharing a lookup can cancel independently of each other.
                using var deadline = new CancellationTokenSource(provider.RequestTimeout);
                var location = key.Coordinates ?? (city.Length == 0
                    ? new ForecastLocation(30.58333, 114.26667, key.Language == "zh" ? "武汉" : "Wuhan", "CN")
                    : await provider.FindCityAsync(city, key.CountryCode, key.Language, deadline.Token));
                var reading = location is { } selected
                    ? await provider.FetchForecastAsync(selected, key.Language, deadline.Token)
                    : null;

                var now = clock.GetUtcNow();
                var lifetime = reading is null ? FreshFor : KeepFor;
                cache.Set(key, new CacheEntry(reading, now + FreshFor, now + lifetime),
                    new MemoryCacheEntryOptions { Size = 1, AbsoluteExpirationRelativeToNow = lifetime });
                return reading;
            }
            catch (Exception exception) when (previous?.Reading is not null &&
                                              exception is HttpRequestException or IOException or JsonException or OperationCanceledException)
            {
                // A failed refresh can itself cross the original expiry; never renew stale data.
                var now = clock.GetUtcNow();
                var remaining = previous.ExpiresAt - now;
                if (remaining <= TimeSpan.Zero) throw;

                var stale = previous.Reading with { Stale = true };
                var retryAt = now.AddSeconds(Random.Shared.Next(45, 76));
                cache.Set(key, new CacheEntry(stale, retryAt < previous.ExpiresAt ? retryAt : previous.ExpiresAt, previous.ExpiresAt),
                    new MemoryCacheEntryOptions { Size = 1, AbsoluteExpirationRelativeToNow = remaining });
                return stale;
            }
        }
        finally
        {
            pending.TryRemove(key, out _);
        }
    }

    private sealed record CacheEntry(WeatherResponse? Reading, DateTimeOffset FreshUntil, DateTimeOffset ExpiresAt);

    private sealed record AirCacheEntry(WeatherAirQualityResponse? Reading, DateTimeOffset FreshUntil, DateTimeOffset ExpiresAt);
}