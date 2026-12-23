using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;

namespace Meowv.Api.Camera.Streaming.WebRtc;

/// <summary>只接收音视频 recvonly offer；不允许通过 SDP 令本机网关任意连接内网地址。</summary>
internal static partial class WebRtcSdpPolicy
{
    [GeneratedRegex(@"^[a-zA-Z0-9+/=_-]{1,256}$", RegexOptions.CultureInvariant)]
    private static partial Regex Token();

    public static string? Sanitize(string? sdp, bool allowLoopback)
    {
        if (sdp is null || sdp.Length > 65536 || sdp.Contains('\0')) return null;
        var lines = sdp.Replace("\r\n", "\n", StringComparison.Ordinal).Split('\n', StringSplitOptions.RemoveEmptyEntries);
        if (lines.Length > 512 || !lines.Contains("v=0")) return null;
        var result = new List<string>();
        var sections = new HashSet<string>(StringComparer.Ordinal);
        var candidates = 0;
        var inMedia = false;
        var recvonly = false;
        foreach (var line in lines)
        {
            if (line.Contains('\r') || line.Length > 4096) return null;
            if (line.StartsWith("m=", StringComparison.Ordinal))
            {
                if (inMedia && !recvonly) return null;
                var parts = line[2..].Split(' ', StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length < 4 || parts[0] is not ("video" or "audio") ||
                    !sections.Add(parts[0]) || parts[2] is not ("UDP/TLS/RTP/SAVPF" or "UDP/TLS/RTP/SAVP")) return null;
                inMedia = true;
                recvonly = false;
            }
            else if (line is "a=sendrecv" or "a=sendonly" or "a=inactive") return null;
            else if (line == "a=recvonly") recvonly = true;
            else if (line.StartsWith("a=candidate:", StringComparison.OrdinalIgnoreCase))
            {
                if (++candidates > 32) return null;
                var parts = line["a=candidate:".Length..].Split(' ', StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length < 8 || !Token().IsMatch(parts[0]) || !int.TryParse(parts[1], out var component) || component != 1 ||
                    !parts[2].Equals("udp", StringComparison.OrdinalIgnoreCase) ||
                    !int.TryParse(parts[5], out var port) || port is < 1024 or > 65535 || !parts[6].Equals("typ", StringComparison.Ordinal) ||
                    parts[7] is not ("host" or "srflx" or "relay" or "prflx")) continue;
                if (!IPAddress.TryParse(parts[4], out var ip) || !IsAllowedAddress(ip, allowLoopback)) continue;
                // 不转发 raddr/rport 等拓展；候选只含实际验证过的 transport address。
                result.Add("a=candidate:" + string.Join(' ', parts.Take(8)));
                continue;
            }
            else if (line.StartsWith("a=remote-candidates:", StringComparison.OrdinalIgnoreCase)) continue;
            else if (line.StartsWith("c=", StringComparison.Ordinal))
            {
                result.Add("c=IN IP4 0.0.0.0");
                continue;
            }
            else if (line.StartsWith("a=rtcp:", StringComparison.Ordinal))
            {
                result.Add("a=rtcp:9 IN IP4 0.0.0.0");
                continue;
            }
            result.Add(line);
        }

        if (!inMedia || !recvonly || !sections.Contains("video")) return null;
        return string.Join("\r\n", result) + "\r\n";
    }

    private static bool IsAllowedAddress(IPAddress address, bool allowLoopback)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        if (IPAddress.IsLoopback(address)) return allowLoopback;
        if (address.AddressFamily == AddressFamily.InterNetworkV6)
        {
            // 仅全局单播；不接受 ULA、link-local、组播或未指定地址。
            var bytes = address.GetAddressBytes();
            return (bytes[0] & 0xe0) == 0x20;
        }
        if (address.AddressFamily != AddressFamily.InterNetwork) return false;
        var b = address.GetAddressBytes();
        return b[0] is > 0 and < 224 and not (10 or 127) &&
            !(b[0] == 100 && b[1] is >= 64 and <= 127) &&
            !(b[0] == 169 && b[1] == 254) &&
            !(b[0] == 172 && b[1] is >= 16 and <= 31) &&
            !(b[0] == 192 && b[1] is 0 or 168) &&
            !(b[0] == 198 && b[1] is 18 or 19);
    }
}
