namespace Meowv.Api.Infrastructure.Http;

/// <summary>
///     浏览器写请求的可信来源校验。Cookie 会话不能依赖 CORS 代替 CSRF 校验，
///     因此使用 Cookie 的模块统一在管线中校验同源 Origin。
/// </summary>
public sealed class TrustedOriginMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context)
    {
        var request = context.Request;
        if (!HttpMethods.IsGet(request.Method) && !HttpMethods.IsHead(request.Method) && !HttpMethods.IsOptions(request.Method))
        {
            var expected = $"{request.Scheme}://{request.Host}";
            if (request.Headers.Origin.Count != 1 ||
                !string.Equals(request.Headers.Origin[0], expected, StringComparison.OrdinalIgnoreCase))
            {
                await ApiProblems.Create(context, StatusCodes.Status403Forbidden, "forbidden", "请求来源无效。").ExecuteAsync(context);
                return;
            }
        }

        await next(context);
    }
}