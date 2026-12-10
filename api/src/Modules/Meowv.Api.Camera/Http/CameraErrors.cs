namespace Meowv.Api.Camera.Http;

internal static class CameraErrors
{
    internal static IResult XiaomiSessionExpired(HttpContext context)
    {
        return ApiProblems.Create(context, StatusCodes.Status409Conflict, "xiaomi_session_expired", "小米登录会话已失效，请在初始化页面重新登录。");
    }
}