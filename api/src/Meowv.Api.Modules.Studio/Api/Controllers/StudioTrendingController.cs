using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Api.Controllers;

[ApiController]
[AllowAnonymous]
[EnableRateLimiting("studio-read")]
[EndpointModule("studio", OptionsType = typeof(StudioOptions))]
public sealed class StudioTrendingController(StudioTrendingService trending) : StudioControllerBase
{
    [HttpGet("/api/studio/trending/github")]
    [EndpointSummary("读取 GitHub 趋势榜，支持编程语言和时间范围。")]
    public Task<IResult> GitHub([FromQuery] string? language, [FromQuery] string? since, CancellationToken cancellationToken)
    {
        var languageFilter = language?.Trim().ToLowerInvariant() ?? "";
        var period = string.IsNullOrWhiteSpace(since) ? null : since.Trim().ToLowerInvariant();
        if (languageFilter.Length > 40 || languageFilter is "." or ".." ||
            languageFilter.Any(ch => !char.IsAsciiLetterOrDigit(ch) && ch is not ('+' or '#' or '.' or '-' or '_')) ||
            period is not (null or "daily" or "weekly" or "monthly"))
            return Task.FromResult(StudioResults.Error(400, "语言或时间范围无效。", StudioErrorCodes.Validation, HttpContext));

        return ReadAsync(() => trending.GetGitHubAsync(languageFilter, period, cancellationToken), cancellationToken);
    }

    [HttpGet("/api/studio/trending/weibo")]
    [EndpointSummary("读取微博热搜榜。")]
    public Task<IResult> Weibo(CancellationToken cancellationToken) =>
        ReadAsync(() => trending.GetWeiboAsync(cancellationToken), cancellationToken);

    [HttpGet("/api/studio/trending/bilibili")]
    [EndpointSummary("读取哔哩哔哩热门视频。")]
    public Task<IResult> Bilibili(CancellationToken cancellationToken) =>
        ReadAsync(() => trending.GetBilibiliAsync(cancellationToken), cancellationToken);

    [HttpGet("/api/studio/trending/xiaohongshu")]
    [EndpointSummary("读取小红书热门话题。")]
    public Task<IResult> Xiaohongshu(CancellationToken cancellationToken) =>
        ReadAsync(() => trending.GetXiaohongshuAsync(cancellationToken), cancellationToken);

    [HttpGet("/api/studio/trending/bbc")]
    [EndpointSummary("读取 BBC News 官方 RSS。")]
    public Task<IResult> Bbc(CancellationToken cancellationToken) =>
        ReadAsync(() => trending.GetBbcAsync(cancellationToken), cancellationToken);

    private async Task<IResult> ReadAsync(Func<Task<StudioTrendingResponse>> fetch, CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "no-store";
        try
        {
            return Results.Json(await fetch(), StudioJson.Options);
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested && StudioTrendingService.IsUpstreamError(error))
        {
            return StudioResults.Error(502, "暂时无法获取榜单。", "trending_unavailable", HttpContext);
        }
    }
}
