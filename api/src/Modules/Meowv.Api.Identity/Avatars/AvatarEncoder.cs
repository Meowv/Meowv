using System.ComponentModel;
using System.Diagnostics;

namespace Meowv.Api.Identity.Avatars;

internal sealed class AvatarEncoder(ApiPaths paths, IOptions<AvatarEncoderOptions> options)
{
    public async Task<byte[]?> EncodeAsync(byte[] content, string extension, CancellationToken cancellationToken)
    {
        if (!ImageSignature.IsSupportedImage(content, extension)) return null;
        var format = extension.ToLowerInvariant() switch
        {
            ".jpg" or ".jpeg" => "jpeg_pipe",
            ".gif" => "gif",
            ".webp" => "webp_pipe",
            _ => "png_pipe"
        };

        var name = OperatingSystem.IsWindows() ? "ffmpeg.exe" : "ffmpeg";
        var bundled = Path.Combine(paths.Root, name);
        var executable = options.Value.Path is { Length: > 0 } path
            ? paths.Resolve(path)
            : File.Exists(bundled)
                ? bundled
                : name;
        var directory = Directory.CreateTempSubdirectory("identity-avatar-");
        var input = Path.Combine(directory.FullName, "source");
        var output = Path.Combine(directory.FullName, "avatar.png");
        try
        {
            await File.WriteAllBytesAsync(input, content, cancellationToken);
            var start = new ProcessStartInfo(executable)
            {
                UseShellExecute = false, RedirectStandardError = true, CreateNoWindow = true
            };
            foreach (var argument in new[]
                     {
                         "-hide_banner", "-loglevel", "error", "-nostdin", "-protocol_whitelist", "file",
                         "-f", format, "-max_pixels", "16000000", "-threads", "1", "-i", input, "-map", "0:v:0",
                         "-map_metadata", "-1", "-vf", "scale=256:256:force_original_aspect_ratio=decrease",
                         "-frames:v", "1", "-threads", "1", "-c:v", "png", "-f", "image2", "-update", "1", output
                     }) start.ArgumentList.Add(argument);

            using var process = Process.Start(start) ?? throw new InvalidOperationException("无法启动头像编码器。");
            var drain = process.StandardError.BaseStream.CopyToAsync(Stream.Null, cancellationToken);
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(5));
            try
            {
                await process.WaitForExitAsync(timeout.Token);
            }
            catch (OperationCanceledException)
            {
                if (!process.HasExited) process.Kill(true);
                await process.WaitForExitAsync(timeout.Token);
                cancellationToken.ThrowIfCancellationRequested();
                return null;
            }
            finally
            {
                await drain;
            }

            var file = new FileInfo(output);
            return process.ExitCode == 0 && file is { Exists: true, Length: > 0 and <= AvatarLimits.MaxBytes }
                ? await File.ReadAllBytesAsync(output, cancellationToken)
                : null;
        }
        catch (Win32Exception)
        {
            throw new IdentityException(503, "头像处理暂不可用。", "avatar_unavailable");
        }
        finally
        {
            directory.Delete(true);
        }
    }
}
