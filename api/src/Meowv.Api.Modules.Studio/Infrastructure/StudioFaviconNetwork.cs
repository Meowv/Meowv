using System.Net;
using System.Net.Sockets;

namespace Meowv.Api.Modules.Studio.Infrastructure;

internal static class StudioFaviconNetwork
{
    private static readonly IPNetwork GlobalV6 = IPNetwork.Parse("2000::/3");
    private static readonly IPNetwork[] ReservedNetworks =
    [
        IPNetwork.Parse("0.0.0.0/8"), IPNetwork.Parse("10.0.0.0/8"), IPNetwork.Parse("100.64.0.0/10"),
        IPNetwork.Parse("127.0.0.0/8"), IPNetwork.Parse("169.254.0.0/16"), IPNetwork.Parse("172.16.0.0/12"),
        IPNetwork.Parse("192.0.0.0/24"), IPNetwork.Parse("192.0.2.0/24"), IPNetwork.Parse("192.88.99.0/24"),
        IPNetwork.Parse("192.168.0.0/16"), IPNetwork.Parse("198.18.0.0/15"), IPNetwork.Parse("198.51.100.0/24"),
        IPNetwork.Parse("203.0.113.0/24"), IPNetwork.Parse("224.0.0.0/3"),
        IPNetwork.Parse("2001::/23"), IPNetwork.Parse("2001:db8::/32"), IPNetwork.Parse("2002::/16"),
        IPNetwork.Parse("3fff::/20")
    ];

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
        if (addresses.Length == 0 || !addresses.All(IsPublic))
            throw new HttpRequestException("Favicon destinations must resolve to public addresses.");

        // Connect to the validated IP directly. TLS still checks the requested hostname.
        var socket = new Socket(SocketType.Stream, ProtocolType.Tcp);
        try
        {
            await socket.ConnectAsync(addresses, destination.Port, cancellationToken);
            return new NetworkStream(socket, ownsSocket: true);
        }
        catch
        {
            socket.Dispose();
            throw;
        }
    }

    private static bool IsPublic(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        if (address.AddressFamily == AddressFamily.InterNetworkV6 &&
            (address.ScopeId != 0 || !GlobalV6.Contains(address))) return false;

        return !ReservedNetworks.Any(network => network.Contains(address));
    }
}
