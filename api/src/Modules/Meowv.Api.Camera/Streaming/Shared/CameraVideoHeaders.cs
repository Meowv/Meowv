using System.Security.Cryptography;

namespace Meowv.Api.Camera.Streaming.Shared;

/// <summary>保留有限的 Annex-B 参数集，使晚加入的输出从可解码关键帧初始化。</summary>
internal sealed class CameraVideoHeaders : IDisposable
{
    private const int MaxHeaderBytes = 128 * 1024;
    private readonly Dictionary<int, byte[]> _headers = [];
    private int _codec;

    public bool Observe(Cs2MediaPacket packet)
    {
        if (!packet.IsVideo) return false;
        if (_codec != packet.CodecId)
        {
            Dispose();
            _codec = packet.CodecId;
        }

        var bytes = packet.Payload.AsSpan();
        var keyframe = packet.IsKeyFrame;
        var offset = StartCode(bytes, 0);
        while (offset >= 0)
        {
            var prefix = bytes[offset + 2] == 1 ? 3 : 4;
            var nal = offset + prefix;
            if (nal >= bytes.Length) break;
            var next = StartCode(bytes, nal + 1);
            var end = next < 0 ? bytes.Length : next;
            var type = _codec == 4 ? bytes[nal] & 31 : (bytes[nal] >> 1) & 63;
            var parameterSet = _codec == 4 ? type is 7 or 8 : type is 32 or 33 or 34;
            keyframe |= _codec == 4 ? type == 5 : type is 16 or 17 or 18 or 19 or 20 or 21;
            if (parameterSet && end - offset <= MaxHeaderBytes / 3)
            {
                if (_headers.Remove(type, out var old)) CryptographicOperations.ZeroMemory(old);
                _headers[type] = bytes[offset..end].ToArray();
            }
            offset = next;
        }
        return keyframe;
    }

    public byte[] CopyWithHeaders(byte[] payload)
    {
        var length = _headers.Values.Sum(h => h.Length);
        if (length == 0) return payload.ToArray();
        var bytes = new byte[length + payload.Length];
        var offset = 0;
        foreach (var header in _headers.OrderBy(pair => pair.Key).Select(pair => pair.Value))
        {
            header.CopyTo(bytes, offset);
            offset += header.Length;
        }
        payload.CopyTo(bytes, offset);
        return bytes;
    }

    private static int StartCode(ReadOnlySpan<byte> data, int start)
    {
        for (var i = start; i + 3 <= data.Length; i++)
            if (data[i] == 0 && data[i + 1] == 0 &&
                (data[i + 2] == 1 || (i + 4 <= data.Length && data[i + 2] == 0 && data[i + 3] == 1)))
                return i;
        return -1;
    }

    public void Dispose()
    {
        foreach (var header in _headers.Values) CryptographicOperations.ZeroMemory(header);
        _headers.Clear();
    }
}
