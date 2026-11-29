using System.Security.Cryptography;
using System.Text;

namespace Meowv.Api.Modules.Studio.Application;

public sealed class StudioOAuthAttempts(IStudioClock clock)
{
    private readonly Lock sync = new();
    private readonly Dictionary<string, Attempt> attempts = new(StringComparer.Ordinal);

    internal StudioOAuthStartResponse? Start(IStudioOAuthProvider provider, string callback, Guid? owner, string? session)
    {
        lock (sync)
        {
            var now = RemoveExpired();
            if (attempts.Count >= 512) return null;
            var state = Token();
            var proof = Token();
            var verifier = Token();
            var challenge = Convert.ToBase64String(Hash(verifier)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
            attempts.Add(state, new Attempt(provider.Name, callback, verifier, Hash(proof), owner, session, now.AddMinutes(10)));
            return new StudioOAuthStartResponse(provider.Authorize(callback, state, challenge), state, proof);
        }
    }

    internal (string Callback, string Verifier)? BeginCallback(string? state, string provider)
    {
        lock (sync)
        {
            if (!TryGet(state, out var entry) || entry.Provider != provider || entry.Status != "pending") return null;
            entry.Status = "exchanging";
            return (entry.Callback, entry.Verifier);
        }
    }

    internal void FinishCallback(string state, StudioOAuthIdentity? identity, string status)
    {
        lock (sync)
        {
            if (!TryGet(state, out var entry) || entry.Status != "exchanging") return;
            entry.Identity = identity;
            entry.Status = status;
        }
    }

    internal (string Status, string? Provider, StudioOAuthIdentity? Identity) Take(
        string? state, string? proof, Guid? owner, string? session)
    {
        lock (sync)
        {
            if (proof is not { Length: 64 } || !TryGet(state, out var entry) ||
                !CryptographicOperations.FixedTimeEquals(entry.ProofHash, Hash(proof)) ||
                entry.Owner != owner || entry.Session != session) return ("oauth_expired", null, null);
            if (entry.Status is "pending" or "exchanging") return ("oauth_pending", null, null);
            attempts.Remove(state!);
            return (entry.Status, entry.Provider, entry.Identity);
        }
    }

    private bool TryGet(string? state, out Attempt entry)
    {
        if (state is { Length: 64 } && attempts.TryGetValue(state, out var item) && item.ExpiresAt > clock.UtcNow)
        {
            entry = item;
            return true;
        }

        entry = null!;
        return false;
    }

    private static string Token() => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
    private static byte[] Hash(string value) => SHA256.HashData(Encoding.ASCII.GetBytes(value));

    private DateTimeOffset RemoveExpired()
    {
        var now = clock.UtcNow;
        foreach (var pair in attempts.Where(pair => pair.Value.ExpiresAt <= now).ToArray()) attempts.Remove(pair.Key);
        return now;
    }

    private sealed record Attempt(string Provider, string Callback, string Verifier, byte[] ProofHash, Guid? Owner,
        string? Session, DateTimeOffset ExpiresAt)
    {
        public string Status { get; set; } = "pending";
        public StudioOAuthIdentity? Identity { get; set; }
    }
}
