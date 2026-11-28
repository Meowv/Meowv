using System.Buffers.Binary;

namespace Meowv.Api.Modules.Studio.Infrastructure;

internal static class StudioFaviconImage
{
    public static StudioFavicon? Read(byte[] bytes)
    {
        ReadOnlySpan<byte> data = bytes;
        if (data.Length >= 33 && data[0] == 0x89 && data.Slice(1, 7).SequenceEqual("PNG\r\n\u001a\n"u8) &&
            data.Slice(12, 4).SequenceEqual("IHDR"u8))
            return Image(bytes, "image/png", BinaryPrimitives.ReadUInt32BigEndian(data[16..]), BinaryPrimitives.ReadUInt32BigEndian(data[20..]));

        if (data.Length >= 13 && (data.StartsWith("GIF87a"u8) || data.StartsWith("GIF89a"u8)))
            return Image(bytes, "image/gif", BinaryPrimitives.ReadUInt16LittleEndian(data[6..]), BinaryPrimitives.ReadUInt16LittleEndian(data[8..]));

        if (data.Length >= 22 && data[0] == 0 && data[1] == 0 && data[2] == 1 && data[3] == 0)
            return ReadIcon(bytes);

        if (data.Length >= 12 && data[0] == 0xff && data[1] == 0xd8)
            return ReadJpeg(bytes);

        if (data.Length >= 30 && data.StartsWith("RIFF"u8) && data.Slice(8, 4).SequenceEqual("WEBP"u8))
            return ReadWebP(bytes);

        return null;
    }

    private static StudioFavicon? Image(byte[] bytes, string contentType, uint width, uint height)
    {
        return width is > 0 and <= 4096 && height is > 0 and <= 4096
            ? new StudioFavicon(bytes, contentType, (int)Math.Min(width, height))
            : null;
    }

    private static StudioFavicon? ReadIcon(byte[] bytes)
    {
        ReadOnlySpan<byte> data = bytes;
        var count = BinaryPrimitives.ReadUInt16LittleEndian(data[4..]);
        var directoryEnd = 6 + count * 16;
        if (directoryEnd > bytes.Length) return null;

        var size = 0;
        for (var offset = 6; offset < directoryEnd; offset += 16)
        {
            var length = BinaryPrimitives.ReadUInt32LittleEndian(data[(offset + 8)..]);
            var position = BinaryPrimitives.ReadUInt32LittleEndian(data[(offset + 12)..]);
            if (length == 0 || position < directoryEnd || (ulong)position + length > (ulong)bytes.Length) continue;
            size = Math.Max(size, Math.Min(data[offset] == 0 ? 256 : data[offset], data[offset + 1] == 0 ? 256 : data[offset + 1]));
        }

        return Image(bytes, "image/x-icon", (uint)size, (uint)size);
    }

    private static StudioFavicon? ReadJpeg(byte[] bytes)
    {
        ReadOnlySpan<byte> data = bytes;
        var offset = 2;
        while (offset + 3 < data.Length && data[offset++] == 0xff)
        {
            while (offset < data.Length && data[offset] == 0xff) offset++;
            if (offset + 2 >= data.Length) break;
            var marker = data[offset++];
            if (marker is 0xda or 0xd9) break;
            var length = BinaryPrimitives.ReadUInt16BigEndian(data[offset..]);
            if (length < 2 || offset + length > data.Length) break;
            if (marker is 0xc0 or 0xc1 or 0xc2 && length >= 8)
                return Image(bytes, "image/jpeg", BinaryPrimitives.ReadUInt16BigEndian(data[(offset + 5)..]),
                    BinaryPrimitives.ReadUInt16BigEndian(data[(offset + 3)..]));
            offset += length;
        }

        return null;
    }

    private static StudioFavicon? ReadWebP(byte[] bytes)
    {
        ReadOnlySpan<byte> data = bytes;
        var chunkType = data.Slice(12, 4);
        if (chunkType.SequenceEqual("VP8X"u8))
        {
            var width = 1u + data[24] + ((uint)data[25] << 8) + ((uint)data[26] << 16);
            var height = 1u + data[27] + ((uint)data[28] << 8) + ((uint)data[29] << 16);
            return Image(bytes, "image/webp", width, height);
        }

        if (chunkType.SequenceEqual("VP8L"u8) && data[20] == 0x2f)
        {
            var dimensions = BinaryPrimitives.ReadUInt32LittleEndian(data[21..]);
            return Image(bytes, "image/webp", (dimensions & 0x3fff) + 1, ((dimensions >> 14) & 0x3fff) + 1);
        }

        if (chunkType.SequenceEqual("VP8 "u8) && data[23] == 0x9d && data[24] == 0x01 && data[25] == 0x2a)
            return Image(bytes, "image/webp", (uint)BinaryPrimitives.ReadUInt16LittleEndian(data[26..]) & 0x3fff,
                (uint)BinaryPrimitives.ReadUInt16LittleEndian(data[28..]) & 0x3fff);

        return null;
    }
}