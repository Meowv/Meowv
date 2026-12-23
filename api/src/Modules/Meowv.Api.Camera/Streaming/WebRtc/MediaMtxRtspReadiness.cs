using System.Net;
using System.Net.Sockets;
using System.Text;

namespace Meowv.Api.Camera.Streaming.WebRtc;

/// <summary>以本机 RTSP DESCRIBE 确认发布已可读，不分配 WHEP peer，也不接收媒体。</summary>
internal static class MediaMtxRtspReadiness
{
    internal static async Task WaitAsync(int port, string path, Func<bool> stopped, CancellationToken cancellationToken)
    {
        // 固定到本机并仅允许程序生成的随机发布路径。
        if (port is <= 0 or > 65535 || path.Length != 38 || !path.StartsWith("meowv-", StringComparison.Ordinal) ||
            !Guid.TryParseExact(path[6..], "N", out _)) throw new ArgumentException("实时媒体准备参数无效。");

        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (stopped()) throw new XiaomiPlaybackException("实时媒体输出已结束，尚未完成 RTSP 发布。", true);
            var status = await ProbeAsync(port, path, cancellationToken);
            if (status == 200)
            {
                if (stopped()) throw new XiaomiPlaybackException("实时媒体输出已结束。", true);
                return;
            }

            // 404：网关尚无发布者；503：临时不可用。连接/探测超时也只在原有建链期限内重试。
            if (status is not (null or 404 or 503))
                throw new XiaomiPlaybackException($"实时媒体网关 RTSP 准备检查失败，状态 {status}。", true);
            await Task.Delay(350, cancellationToken);
        }
    }

    private static async Task<int?> ProbeAsync(int port, string path, CancellationToken cancellationToken)
    {
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        deadline.CancelAfter(TimeSpan.FromSeconds(2));
        using var client = new TcpClient(AddressFamily.InterNetwork);
        try
        {
            await client.ConnectAsync(IPAddress.Loopback, port, deadline.Token);
            await using var stream = client.GetStream();
            var request = Encoding.ASCII.GetBytes($"DESCRIBE rtsp://127.0.0.1:{port}/{path} RTSP/1.0\r\nCSeq: 1\r\nAccept: application/sdp\r\n\r\n");
            await stream.WriteAsync(request, deadline.Token);

            // 只读取有界的状态行，不读取或记录 SDP。
            var line = new byte[256];
            var length = 0;
            while (length < line.Length)
            {
                var count = await stream.ReadAsync(line.AsMemory(length), deadline.Token);
                if (count == 0) return null;
                length += count;
                var end = Array.IndexOf(line, (byte)'\n', 0, length);
                if (end < 0) continue;
                var statusLine = Encoding.ASCII.GetString(line, 0, end).TrimEnd('\r');
                var parts = statusLine.Split(' ', 3, StringSplitOptions.RemoveEmptyEntries);
                return parts.Length >= 2 && parts[0] == "RTSP/1.0" && int.TryParse(parts[1], out var status)
                    ? status : -1;
            }

            return -1;
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested &&
                                          exception is SocketException or IOException or OperationCanceledException)
        {
            return null;
        }
    }
}
