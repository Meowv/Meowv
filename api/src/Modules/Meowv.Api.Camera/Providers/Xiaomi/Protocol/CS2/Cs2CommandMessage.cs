namespace Meowv.Api.Camera.Providers.Xiaomi.Protocol.CS2;

internal sealed record Cs2CommandMessage(int Command, byte[] Body);