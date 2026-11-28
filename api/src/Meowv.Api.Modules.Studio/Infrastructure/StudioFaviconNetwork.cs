using System.Net;
using System.Net.Sockets;

namespace Meowv.Api.Modules.Studio.Infrastructure;

internal static class StudioFaviconNetwork
{
    public static bool Allows(Uri uri)
    {
        return uri.IsAbsoluteUri && uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort &&
               StudioFaviconService.NormalizeHost(uri.AbsoluteUri) is not null;
    }

    public static async ValueTask<Stream> ConnectAsync(SocketsHttpConnectionContext context, CancellationToken cancellationToken)
    {
        var destination = context.DnsEndPoint;
        if (destination.Port != 443 || context.InitialRequestMessage.RequestUri is not { } uri ||
            !Allows(uri) || !string.Equals(destination.Host, uri.IdnHost, StringComparison.OrdinalIgnoreCase))
            throw new HttpRequestException("Invalid favicon destination.");

        var addresses = await Dns.GetHostAddressesAsync(destination.Host, cancellationToken);
        if (addresses.Length == 0 || !addresses.All(StudioPublicAddress.IsPublic))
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
