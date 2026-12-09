namespace Meowv.Api.Infrastructure.Authentication;

public static class ApiCredentials
{
    public static ApiCredential ReadAccessCode(HttpRequest request)
    {
        return Read(request, "Authorization", "Bearer ");
    }

    public static ApiCredential ReadManagementToken(HttpRequest request)
    {
        return Read(request, "X-Api-Bootstrap-Token", null);
    }

    private static ApiCredential Read(HttpRequest request, string headerName, string? prefix)
    {
        var header = request.Headers[headerName];
        if (request.Query.ContainsKey("access_token"))
            return new ApiCredential(ApiCredentialState.Invalid, null);
        if (header.Count == 0) return new ApiCredential(ApiCredentialState.Missing, null);
        if (header.Count != 1) return new ApiCredential(ApiCredentialState.Invalid, null);

        var value = header.ToString();
        if (prefix is not null)
        {
            if (!value.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                return new ApiCredential(ApiCredentialState.Invalid, null);
            value = value[prefix.Length..];
        }

        value = value.Trim();
        return value.Length == 0
            ? new ApiCredential(ApiCredentialState.Invalid, null)
            : new ApiCredential(ApiCredentialState.Valid, value);
    }
}