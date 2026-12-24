using System.Buffers.Binary;
using System.Xml;

namespace Meowv.Api.MeowvOS.Catalog.Favicons;

internal static class FaviconImage
{
    public static FaviconAsset? Read(byte[] bytes)
    {
        ReadOnlySpan<byte> data = bytes;
        if (data.Length >= 33 && data[0] == 0x89 && data.Slice(1, 7).SequenceEqual("PNG\r\n\u001a\n"u8) &&
            data.Slice(12, 4).SequenceEqual("IHDR"u8))
            return Image(bytes, "image/png", BinaryPrimitives.ReadUInt32BigEndian(data[16..]), BinaryPrimitives.ReadUInt32BigEndian(data[20..]));

        if (data.Length >= 13 && (data.StartsWith("GIF87a"u8) || data.StartsWith("GIF89a"u8)))
            return Image(bytes, "image/gif", BinaryPrimitives.ReadUInt16LittleEndian(data[6..]), BinaryPrimitives.ReadUInt16LittleEndian(data[8..]));

        switch (data.Length)
        {
            case >= 22 when data[0] == 0 && data[1] == 0 && data[2] == 1 && data[3] == 0:
                return ReadIcon(bytes);
            case >= 12 when data[0] == 0xff && data[1] == 0xd8:
                return ReadJpeg(bytes);
            case >= 30 when data.StartsWith("RIFF"u8) && data.Slice(8, 4).SequenceEqual("WEBP"u8):
                return ReadWebP(bytes);
        }

        if (data.StartsWith("\uFEFF"u8)) data = data[3..];
        return data.TrimStart(" \t\r\n"u8).StartsWith("<"u8) ? ReadSvg(bytes) : null;
    }

    private static FaviconAsset? Image(byte[] bytes, string contentType, uint width, uint height)
    {
        return width is > 0 and <= 4096 && height is > 0 and <= 4096
            ? new FaviconAsset(bytes, contentType, (int)Math.Min(width, height))
            : null;
    }

    private static FaviconAsset? ReadIcon(byte[] bytes)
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

    private static FaviconAsset? ReadJpeg(byte[] bytes)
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

    private static FaviconAsset? ReadWebP(byte[] bytes)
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

    private static FaviconAsset? ReadSvg(byte[] bytes)
    {
        // The original bytes are served to browsers, which may process internal entities.
        if (bytes.AsSpan().IndexOf("<!ENTITY"u8) >= 0) return null;
        try
        {
            using var stream = new MemoryStream(bytes, false);
            using var reader = XmlReader.Create(stream, new XmlReaderSettings
            {
                DtdProcessing = DtdProcessing.Ignore,
                XmlResolver = null
            });
            // Read to EOF before accepting the image so a truncated response can fall back.
            while (reader.Read())
            {
                if (reader.NodeType == XmlNodeType.ProcessingInstruction) return null;
                if (reader.NodeType != XmlNodeType.Element) continue;
                if (reader.Depth == 0 && (reader.LocalName != "svg" ||
                                          reader.NamespaceURI != "http://www.w3.org/2000/svg")) return null;
                if (reader.LocalName.Equals("script", StringComparison.OrdinalIgnoreCase) ||
                    reader.LocalName.Equals("foreignObject", StringComparison.OrdinalIgnoreCase)) return null;
                while (reader.MoveToNextAttribute())
                    if (reader.LocalName.StartsWith("on", StringComparison.OrdinalIgnoreCase) ||
                        reader.Value.Contains("javascript:", StringComparison.OrdinalIgnoreCase))
                        return null;

                reader.MoveToElement();
            }

            return new FaviconAsset(bytes, "image/svg+xml", 0, true);
        }
        catch (XmlException)
        {
            return null;
        }
    }
}