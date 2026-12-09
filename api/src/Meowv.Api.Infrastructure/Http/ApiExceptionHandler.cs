using Microsoft.AspNetCore.Diagnostics;

namespace Meowv.Api.Infrastructure.Http;

public static class ApiExceptionHandler
{
    public static Task HandleAsync(HttpContext context)
    {
        var error = context.Features.Get<IExceptionHandlerFeature>()?.Error;
        var status = error is BadHttpRequestException bad ? bad.StatusCode : StatusCodes.Status500InternalServerError;
        var code = status < 500 ? "validation_error" : "internal_error";
        var message = status < 500 ? "请求参数无效。" : "服务暂时不可用。";
        return ApiProblems.Create(context, status, code, message).ExecuteAsync(context);
    }
}
