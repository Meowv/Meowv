using System.Buffers.Binary;
using System.Net;
using System.Text;

internal sealed class StudioProviderFixtureState
{
    public volatile bool Offline;
}

internal sealed class StudioProviderFixture(StudioProviderFixtureState state) : HttpMessageHandler
{
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var url = request.RequestUri!;
        var result = url.Host switch
        {
            "api.open-meteo.com" => state.Offline ? Missing(HttpStatusCode.ServiceUnavailable) : Json(
                """
                {
                  "timezone":"Asia/Shanghai","utc_offset_seconds":28800,
                  "current":{"temperature_2m":20,"weather_code":0,"time":1795900000,"is_day":1,
                             "wind_gusts_10m":8.5,"visibility":8500,"dew_point_2m":10,"pressure_msl":1014,"cloud_cover":42},
                  "hourly":{"time":[1795903200,1795906800],"temperature_2m":[19,null],"weather_code":[1,null],"is_day":[1,0],
                            "wind_speed_10m":[6.3,null],"wind_direction_10m":[40,null],"apparent_temperature":[17,null]},
                  "daily":{"time":[1795881600,1795968000],"temperature_2m_min":[13,12],"temperature_2m_max":[22,21],"weather_code":[0,61],"wind_speed_10m_max":[8,10],"wind_gusts_10m_max":[11,12]}
                }
                """),
            "air-quality-api.open-meteo.com" => state.Offline ? Missing(HttpStatusCode.ServiceUnavailable) : Json(
                """{"current":{"us_aqi":42,"pm2_5":9,"pm10":15,"time":1795900000}}"""),
            "geocoding-api.open-meteo.com" => state.Offline ? Missing(HttpStatusCode.ServiceUnavailable) : Json("""{"results":[]}"""),
            "weibo.com" => state.Offline ? Missing(HttpStatusCode.ServiceUnavailable) : Json(
                """{"ok":1,"data":{"realtime":[{"word":"fixture","raw_hot":100}]}}"""),
            "s2.googleusercontent.com" => Icon(16),
            "direct.fixture.test" when url.AbsolutePath == "/favicon.ico" => Icon(48),
            "manifest.fixture.test" when url.AbsolutePath == "/" => Body(
                """<head><link rel="icon" href="https://127.0.0.1/private.png"><link rel="icon" href="/tiny.png"><link rel="manifest" href="/manifest.json"></head>""", "text/html"),
            "manifest.fixture.test" when url.AbsolutePath == "/tiny.png" => Icon(20),
            "manifest.fixture.test" when url.AbsolutePath == "/manifest.json" => Json(
                """{"icons":[{"src":"/large.png","sizes":"64x64","type":"image/png"}]}"""),
            "manifest.fixture.test" when url.AbsolutePath == "/large.png" => Icon(64),
            "127.0.0.1" => throw new InvalidOperationException("The favicon service must reject literal private hosts."),
            _ => Missing(HttpStatusCode.NotFound),
        };
        return Task.FromResult(result);
    }

    private static HttpResponseMessage Icon(uint size)
    {
        // The image sniffer reads the PNG header and IHDR dimensions.
        var bytes = new byte[33];
        bytes[0] = 0x89;
        "PNG\r\n\u001a\n"u8.CopyTo(bytes.AsSpan(1));
        "IHDR"u8.CopyTo(bytes.AsSpan(12));
        BinaryPrimitives.WriteUInt32BigEndian(bytes.AsSpan(16), size);
        BinaryPrimitives.WriteUInt32BigEndian(bytes.AsSpan(20), size);
        return new(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) };
    }

    private static HttpResponseMessage Json(string value) => Body(value, "application/json");
    private static HttpResponseMessage Body(string value, string mime) => new(HttpStatusCode.OK)
        { Content = new StringContent(value, Encoding.UTF8, mime) };
    private static HttpResponseMessage Missing(HttpStatusCode status) => new(status);
}
