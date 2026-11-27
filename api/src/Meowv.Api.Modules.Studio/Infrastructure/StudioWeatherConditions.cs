namespace Meowv.Api.Modules.Studio.Infrastructure;

internal static class StudioWeatherConditions
{
    public static (string Icon, string Label) Describe(int code, bool day, string language)
    {
        var (icon, zh, en) = code switch
        {
            0 => (day ? "☀️" : "🌙", "晴", "Clear"),
            1 => (day ? "🌤️" : "🌙", "大部晴朗", "Mostly clear"),
            2 => ("⛅", "多云", "Partly cloudy"),
            3 => ("☁️", "阴", "Overcast"),
            45 => ("🌫️", "雾", "Fog"),
            48 => ("🌫️", "雾凇", "Rime fog"),
            51 => ("🌦️", "小毛毛雨", "Light drizzle"),
            53 => ("🌦️", "毛毛雨", "Drizzle"),
            55 => ("🌧️", "大毛毛雨", "Heavy drizzle"),
            56 => ("🌧️", "冻毛毛雨", "Freezing drizzle"),
            57 => ("🌧️", "强冻毛毛雨", "Heavy freezing drizzle"),
            61 => ("🌧️", "小雨", "Light rain"),
            63 => ("🌧️", "中雨", "Rain"),
            65 => ("🌧️", "大雨", "Heavy rain"),
            66 => ("🌧️", "冻雨", "Freezing rain"),
            67 => ("🌧️", "强冻雨", "Heavy freezing rain"),
            71 => ("🌨️", "小雪", "Light snow"),
            73 => ("❄️", "中雪", "Snow"),
            75 => ("❄️", "大雪", "Heavy snow"),
            77 => ("❄️", "雪粒", "Snow grains"),
            80 => ("🌦️", "小阵雨", "Light showers"),
            81 => ("🌧️", "阵雨", "Showers"),
            82 => ("🌧️", "大阵雨", "Heavy showers"),
            85 => ("🌨️", "小阵雪", "Light snow showers"),
            86 => ("❄️", "阵雪", "Snow showers"),
            95 => ("⛈️", "雷暴", "Thunderstorm"),
            96 => ("⛈️", "雷暴夹冰雹", "Thunderstorm with hail"),
            99 => ("⛈️", "强雷暴夹冰雹", "Heavy thunderstorm with hail"),
            _ => ("🌡️", "未知天气", "Unknown conditions")
        };
        return (icon, language == "zh" ? zh : en);
    }
}
