using System.Buffers.Binary;
using System.Net;
using System.Text;

namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioWeatherLocation(ApiPaths paths)
{
    private const int HeaderBytes = 256;
    private const int VectorBytes = 256 * 256 * 8;
    private const int SegmentBytes = 14;
    private const int DataStart = HeaderBytes + VectorBytes;
    private const int MaxBytes = 64 * 1024 * 1024;
    private readonly Lazy<byte[]?> database = new(() => Read(paths.Resolve("data/studio/ip2region.xdb")));

    public (string City, string CountryCode)? Find(IPAddress? address)
    {
        if (address is null) return null;
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        var bytes = address.GetAddressBytes();
        if (bytes.Length != 4 || !StudioPublicAddress.IsPublic(address) || database.Value is not { } content)
            return null;

        return Find(content, bytes);
    }

    internal static (string City, string CountryCode)? Find(ReadOnlySpan<byte> content, ReadOnlySpan<byte> address)
    {
        if (content.Length < DataStart + SegmentBytes || address.Length != 4) return null;
        var structure = BinaryPrimitives.ReadUInt16LittleEndian(content);
        // IPv4 records use two little-endian boundaries, a length and an offset.
        if (structure != 2 && (structure != 3 ||
                               BinaryPrimitives.ReadUInt16LittleEndian(content[16..]) != 4 ||
                               BinaryPrimitives.ReadUInt16LittleEndian(content[18..]) != 4)) return null;

        var firstSegment = BinaryPrimitives.ReadUInt32LittleEndian(content[8..]);
        var lastSegment = BinaryPrimitives.ReadUInt32LittleEndian(content[12..]);
        if (firstSegment < DataStart || lastSegment < firstSegment || lastSegment > content.Length - SegmentBytes)
            return null;

        var vector = HeaderBytes + (address[0] * 256 + address[1]) * 8;
        var start = BinaryPrimitives.ReadUInt32LittleEndian(content[vector..]);
        var end = BinaryPrimitives.ReadUInt32LittleEndian(content[(vector + 4)..]);
        if (start < firstSegment || end < start || end > lastSegment ||
            (start - firstSegment) % SegmentBytes != 0 || (end - start) % SegmentBytes != 0)
            return null;

        var ip = BinaryPrimitives.ReadUInt32BigEndian(address);
        var low = 0;
        var high = (int)((end - start) / SegmentBytes);
        while (low <= high)
        {
            var mid = low + (high - low) / 2;
            var segment = content.Slice((int)start + mid * SegmentBytes, SegmentBytes);
            if (ip < BinaryPrimitives.ReadUInt32LittleEndian(segment))
            {
                high = mid - 1;
            }
            else if (ip > BinaryPrimitives.ReadUInt32LittleEndian(segment[4..]))
            {
                low = mid + 1;
            }
            else
            {
                var length = BinaryPrimitives.ReadUInt16LittleEndian(segment[8..]);
                var pointer = BinaryPrimitives.ReadUInt32LittleEndian(segment[10..]);
                if (length is 0 or > 1024 || pointer < DataStart || pointer + (long)length > firstSegment)
                    return null;
                return Parse(Encoding.UTF8.GetString(content.Slice((int)pointer, length)));
            }
        }

        return null;
    }

    private static (string City, string CountryCode)? Parse(string region)
    {
        var parts = region.Split('|', StringSplitOptions.TrimEntries);
        if (parts.Length != 5 || parts[0] is "" or "0" or "Reserved") return null;

        // Current records end in an ISO country code. Older records include an area slot before the province.
        var hasCountryCode = parts[4] is [>= 'A' and <= 'Z', >= 'A' and <= 'Z'];
        var countryCode = hasCountryCode ? parts[4] : parts[0] == "中国" ? "CN" : "";
        var city = hasCountryCode ? parts[2] : parts[3];
        var province = hasCountryCode ? parts[1] : parts[2];
        if (city is "" or "0") city = province;
        foreach (var suffix in new[] { "特别行政区", "自治区", "市", "省" })
            if (city.EndsWith(suffix, StringComparison.Ordinal))
            {
                city = city[..^suffix.Length];
                break;
            }

        if (city.Length is < 2 or > 40 || !city.Any(char.IsLetter) ||
            city.Any(character => !char.IsLetterOrDigit(character) && character is not (' ' or '-' or '.' or '\'' or '’')))
            return null;
        return (city, countryCode);
    }

    private static byte[]? Read(string path)
    {
        try
        {
            using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete);
            if (stream.Length is < DataStart + SegmentBytes or > MaxBytes) return null;
            var content = new byte[(int)stream.Length];
            stream.ReadExactly(content);
            return content;
        }
        catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }
}