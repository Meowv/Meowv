namespace Meowv.Api.Host.Hosting;

public static class ApiConfiguration
{
    public static WebApplicationBuilder CreateBuilder(string[] args)
    {
        var host = new ConfigurationBuilder().AddEnvironmentVariables("ASPNETCORE_").AddEnvironmentVariables("DOTNET_").AddCommandLine(args).Build();

        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            Args = args,
            ContentRootPath = Path.GetFullPath(host["contentRoot"] ?? AppContext.BaseDirectory)
        });
        builder.Configuration.Sources.Clear();
        builder.Configuration.AddConfiguration(host).AddJsonFile("appsettings.json", false, false);

        builder.Configuration.AddJsonFile($"appsettings.{builder.Environment.EnvironmentName}.json", true, false);
        builder.Configuration.AddEnvironmentVariables().AddCommandLine(args);
        if (string.IsNullOrWhiteSpace(builder.Configuration["urls"]) &&
            builder.Configuration["Server:Urls"] is { Length: > 0 } defaultUrls)
            builder.WebHost.UseSetting("urls", defaultUrls);

        return builder;
    }
}