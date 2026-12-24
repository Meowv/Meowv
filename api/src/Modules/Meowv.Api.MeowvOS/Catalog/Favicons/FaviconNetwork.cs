using System.Net;
using System.Net.Sockets;

namespace Meowv.Api.MeowvOS.Catalog.Favicons;

internal static class FaviconNetwork
{
    public static string? NormalizeHost(string? url)
    {
        if (string.IsNullOrWhiteSpace(url) || url.Length > 2048) return null;
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) ||
            !string.IsNullOrEmpty(uri.UserInfo)) return null;

        var host = uri.IdnHost.ToLowerInvariant();
        if (uri.HostNameType != UriHostNameType.Dns || !host.Contains('.') ||
            IPAddress.TryParse(host, out _) || host.EndsWith('.') ||
            host.EndsWith(".localhost", StringComparison.Ordinal) ||
            host.EndsWith(".local", StringComparison.Ordinal) ||
            host.EndsWith(".internal", StringComparison.Ordinal)) return null;
        return host;
    }

    public static bool AllowsProvider(Uri source)
    {
        // Keep provider requests on their fixed hosts, including after redirects.
        return source.Scheme == Uri.UriSchemeHttps && source.IsDefaultPort &&
               string.IsNullOrEmpty(source.UserInfo) && source.IdnHost is
                   "s2.googleusercontent.com" or "www.google.com" or "t0.gstatic.com" or "t1.gstatic.com" or
                   "t2.gstatic.com" or "t3.gstatic.com" or "icons.duckduckgo.com" or "favicone.com";
    }

    public static bool AllowsSite(Uri uri)
    {
        return uri.IsAbsoluteUri &&
               (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp) &&
               uri.IsDefaultPort && NormalizeHost(uri.AbsoluteUri) is not null;
    }

    public static async ValueTask<Stream> ConnectAsync(SocketsHttpConnectionContext context, CancellationToken cancellationToken)
    {
        var destination = context.DnsEndPoint;
        if (context.InitialRequestMessage.RequestUri is not { } uri ||
            !AllowsSite(uri) || destination.Port != uri.Port ||
            !string.Equals(destination.Host, uri.IdnHost, StringComparison.OrdinalIgnoreCase))
            throw new HttpRequestException("Invalid favicon destination.");

        var addresses = await Dns.GetHostAddressesAsync(destination.Host, cancellationToken);
        if (addresses.Length == 0 || !addresses.All(FaviconPublicAddress.IsPublic))
            throw new HttpRequestException("Favicon destinations must resolve to public addresses.");

        // Connect to the validated IP directly. TLS still checks the requested hostname.
        var socket = new Socket(SocketType.Stream, ProtocolType.Tcp);
        try
        {
            await socket.ConnectAsync(addresses, destination.Port, cancellationToken);
            return new NetworkStream(socket, true);
        }
        catch
        {
            socket.Dispose();
            throw;
        }
    }
}