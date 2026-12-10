using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace Meowv.Api.IntegrationTests;

public sealed class ApiContractTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private HttpClient Client => factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

    private HttpRequestMessage Management(string path, HttpMethod? method = null)
    {
        var request = new HttpRequestMessage(method ?? HttpMethod.Get, path);
        request.Headers.Add("X-Api-Bootstrap-Token", ApiFactory.ManagementToken);
        return request;
    }

    [Fact]
    public async Task AnonymousProfileIsRejected()
    {
        using var client = Client;
        using var response = await client.GetAsync("/api/v1/identity/users/me");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task UnknownSessionCookieIsRejected()
    {
        using var client = Client;
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/v1/identity/users/me");
        request.Headers.Add("Cookie", $"__Secure-meowv_session={new string('a', 64)}");
        using var response = await client.SendAsync(request);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task ManagementEndpointsRequireBootstrapToken()
    {
        using var client = Client;

        using var anonymous = await client.GetAsync("/api/v1/identity/admin/stats");
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        using var authorized = await client.SendAsync(Management("/api/v1/identity/admin/stats"));
        Assert.Equal(HttpStatusCode.OK, authorized.StatusCode);
        using var document = JsonDocument.Parse(await authorized.Content.ReadAsStringAsync());
        Assert.Equal(0, document.RootElement.GetProperty("users").GetInt64());
    }

    [Fact]
    public async Task SetupSessionProbeRequiresBootstrapToken()
    {
        using var client = Client;

        using var anonymous = await client.GetAsync("/api/v1/setup/session");
        Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        using var authorized = await client.SendAsync(Management("/api/v1/setup/session"));
        Assert.Equal(HttpStatusCode.NoContent, authorized.StatusCode);
    }

    [Fact]
    public async Task SetupPageIsServedWithoutCredentials()
    {
        using var client = Client;
        using var response = await client.GetAsync("/setup");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var html = await response.Content.ReadAsStringAsync();
        Assert.Contains("用户账户", html, StringComparison.Ordinal);
        Assert.DoesNotContain("系统授权码", html, StringComparison.Ordinal);
    }

    [Fact]
    public async Task EndpointCatalogExposesIdentityAndNoAccessCode()
    {
        using var client = Client;
        using var response = await client.GetAsync("/api/v1/system/docs");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("\"identity\"", body, StringComparison.Ordinal);
        Assert.Contains("/api/v1/identity/users/me", body, StringComparison.Ordinal);
        Assert.DoesNotContain("\"auth\"", body, StringComparison.Ordinal);
        Assert.DoesNotContain("通用授权码", body, StringComparison.Ordinal);
        Assert.DoesNotContain("Bearer YOUR_ACCESS_CODE", body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task DisabledModulesFailClosed()
    {
        using var client = Client;

        // 关闭的模块按 503 拒绝，而不是继续提供匿名访问。
        using var camera = await client.GetAsync("/api/v1/camera/devices");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, camera.StatusCode);

        using var music = await client.GetAsync("/api/v1/music/access");
        Assert.Equal(HttpStatusCode.ServiceUnavailable, music.StatusCode);
    }

    [Fact]
    public async Task ReadinessReportsIdentity()
    {
        using var client = Client;
        using var response = await client.GetAsync("/api/v1/system/health/ready");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains("\"identity\"", body, StringComparison.Ordinal);
        Assert.Contains("\"ready\"", body, StringComparison.Ordinal);
    }

    [Fact]
    public async Task LoginChallengeRejectsUntrustedOrigin()
    {
        using var client = Client;
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/identity/email-challenges")
        {
            Content = new StringContent("""{"email":"someone@example.com"}""", Encoding.UTF8, "application/json")
        };
        using var response = await client.SendAsync(request);

        // 缺少同源 Origin 时必须拒绝，且不会尝试投递邮件。
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }
}
