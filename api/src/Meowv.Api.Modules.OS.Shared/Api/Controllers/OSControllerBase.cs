using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace Meowv.Api.Modules.OS.Shared.Api.Controllers;

public abstract class OSControllerBase : ControllerBase, IAsyncActionFilter
{
    [NonAction]
    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        if (!context.ModelState.IsValid)
        {
            var details = context.ModelState
                .Where(entry => entry.Value?.Errors.Count > 0)
                .SelectMany(entry => entry.Value!.Errors.Select(error =>
                    new OSApiErrorDetail(entry.Key, string.IsNullOrWhiteSpace(error.ErrorMessage) ? "参数无效。" : error.ErrorMessage)))
                .ToList();

            throw new OSApiException(StatusCodes.Status400BadRequest, "请求参数无效。", OSErrorCodes.Validation, details);
        }

        await next();
    }
}