namespace Meowv.Api.Infrastructure.Authentication;

public static class ApiCredentials
{
    public static ApiCredential ReadManagementToken(HttpRequest request)
    {
        var header = request.Headers["X-Api-Bootstrap-Token"];
        // 查询串中的凭据会进入日志与浏览器历史，直接视为无效。
        if (request.Query.ContainsKey("access_token"))
            return new ApiCredential(ApiCredentialState.Invalid, null);
        if (header.Count == 0) return new ApiCredential(ApiCredentialState.Missing, null);
        if (header.Count != 1) return new ApiCredential(ApiCredentialState.Invalid, null);

        var value = header.ToString().Trim();
        return value.Length == 0
            ? new ApiCredential(ApiCredentialState.Invalid, null)
            : new ApiCredential(ApiCredentialState.Valid, value);
    }
}
