using System.Globalization;
using Microsoft.Extensions.Primitives;

namespace Meowv.Api.Modules.OS.Workspace.Api;

internal static class OSRevision
{
    public static long? Parse(StringValues value, string resource)
    {
        if (value is not [{ } tag]) return null;
        var prefix = $"\"{resource}-";
        return tag.StartsWith(prefix, StringComparison.Ordinal) && tag.EndsWith('"') &&
               long.TryParse(tag.AsSpan(prefix.Length, tag.Length - prefix.Length - 1),
                   NumberStyles.None, CultureInfo.InvariantCulture, out var revision) &&
               tag == Format(resource, revision)
            ? revision
            : null;
    }

    public static string Format(string resource, long revision)
    {
        return $"\"{resource}-{revision.ToString(CultureInfo.InvariantCulture)}\"";
    }
}