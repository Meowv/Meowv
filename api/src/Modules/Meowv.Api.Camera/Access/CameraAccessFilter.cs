namespace Meowv.Api.Camera.Access;

/// <summary>
///     摄像头业务端点的统一准入检查：先确认登录与授权，再进入端点，
///     避免同一规则在多个端点重复实现。失败时明确区分 401 / 403 / 503。
/// </summary>
internal sealed class CameraAccessFilter(IUserSessionAccessor sessions, CameraAccessService access) : IEndpointFilter
{
    private static readonly object DecisionKey = new();

    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        var http = context.HttpContext;
        var session = await sessions.ResolveAsync(http, http.RequestAborted);
        var decision = await access.EvaluateAsync(session, http.RequestAborted);
        switch (decision.Status)
        {
            case CameraAccessStatus.Unauthenticated:
                return ApiProblems.Create(http, StatusCodes.Status401Unauthorized, "unauthorized", "请先登录。");
            case CameraAccessStatus.Forbidden:
                return ApiProblems.Create(http, StatusCodes.Status403Forbidden, "camera_forbidden", "当前账户没有摄像头使用权限。");
            case CameraAccessStatus.Unavailable:
                return ApiProblems.Create(http, StatusCodes.Status503ServiceUnavailable, "camera_unavailable", "摄像头服务暂不可用。");
        }

        http.Items[DecisionKey] = decision;
        return await next(context);
    }

    /// <summary>读取已通过的准入结果；未经过滤器的端点返回 null。</summary>
    internal static CameraAccessDecision? Decision(HttpContext context)
    {
        return context.Items.TryGetValue(DecisionKey, out var value) ? value as CameraAccessDecision : null;
    }
}