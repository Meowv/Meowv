using System.Security.Cryptography;
using Microsoft.Data.Sqlite;

namespace Meowv.Api.Camera.Providers.Xiaomi.Authentication;

internal sealed class XiaomiCredentialCache(CameraDatabase database, IOptions<XiaomiModuleOptions> module)
{
    private readonly Lock _sessionGate = new();
    private bool _initialized;
    private long _sessionVersion;

    public event Action<long>? SessionChanged;

    public long GetSessionVersion()
    {
        return Volatile.Read(ref _sessionVersion);
    }

    public void Initialize()
    {
        lock (_sessionGate)
        {
            if (_initialized) return;
            using var cipher = XiaomiSessionEnvelope.CreateCipher(module.Value.SessionKey);
            using var connection = database.OpenConnection();
            using var command = connection.CreateCommand();
            _ = Read(command, cipher);
            _initialized = true;
        }
    }

    public XiaomiCloudCredentials? TryLoad()
    {
        return TryLoad(out _);
    }

    public XiaomiCloudCredentials? TryLoad(out long version)
    {
        lock (_sessionGate)
        {
            version = _sessionVersion;
            using var connection = OpenConnection();
            using var command = connection.CreateCommand();
            using var cipher = XiaomiSessionEnvelope.CreateCipher(module.Value.SessionKey);
            return Read(command, cipher);
        }
    }

    private static XiaomiCloudCredentials? Read(SqliteCommand command, AesGcm cipher)
    {
        command.CommandText = "SELECT sealed_credential FROM xiaomi_camera_state WHERE id = 1;";
        using var reader = command.ExecuteReader();
        if (!reader.Read() || reader.IsDBNull(0)) return null;
        if (reader.GetValue(0) is not byte[] envelope) throw new CryptographicException();

        // 未知版本、损坏密文或字段无效都拒绝读取，绝不降级或自动清空。
        var credentials = XiaomiSessionEnvelope.Open(cipher, envelope);
        return IsValid(credentials) ? credentials : throw new CryptographicException();
    }

    public void Save(XiaomiCloudCredentials credentials)
    {
        ArgumentNullException.ThrowIfNull(credentials);
        if (!IsValid(credentials)) throw new InvalidOperationException("小米云会话字段无效。");

        using var cipher = XiaomiSessionEnvelope.CreateCipher(module.Value.SessionKey);
        var envelope = XiaomiSessionEnvelope.Seal(cipher, credentials);
        long changedVersion;
        lock (_sessionGate)
        {
            using var connection = OpenConnection();
            using var command = connection.CreateCommand();
            command.CommandText = """
                                  INSERT INTO xiaomi_camera_state (
                                      id, sealed_credential, created_at, updated_at
                                  ) VALUES (
                                      1, $value, $now, $now
                                  )
                                  ON CONFLICT(id) DO UPDATE SET
                                      sealed_credential = excluded.sealed_credential,
                                      updated_at = excluded.updated_at;
                                  """;
            command.Parameters.AddWithValue("$value", envelope);
            command.Parameters.AddWithValue("$now", DateTimeOffset.UtcNow.ToString("O"));
            _ = command.ExecuteNonQuery();
            changedVersion = Interlocked.Increment(ref _sessionVersion);
        }

        SessionChanged?.Invoke(changedVersion);
    }

    public bool Clear(long? expectedVersion = null)
    {
        long changedVersion;
        lock (_sessionGate)
        {
            // 旧请求的失败只能清除自己使用的会话，不能覆盖稍后保存的新登录。
            if (expectedVersion is { } expected && expected != _sessionVersion) return false;
            using var connection = OpenConnection();
            using var command = connection.CreateCommand();
            command.CommandText = """
                                  UPDATE xiaomi_camera_state
                                  SET sealed_credential = NULL,
                                      updated_at = $now
                                  WHERE id = 1;
                                  """;
            command.Parameters.AddWithValue("$now", DateTimeOffset.UtcNow.ToString("O"));
            _ = command.ExecuteNonQuery();
            changedVersion = Interlocked.Increment(ref _sessionVersion);
        }

        SessionChanged?.Invoke(changedVersion);
        return true;
    }

    private SqliteConnection OpenConnection()
    {
        if (!_initialized) throw new InvalidOperationException("摄像头会话存储未就绪。");
        return database.OpenConnection();
    }

    private static bool IsValid(XiaomiCloudCredentials? credentials)
    {
        if (credentials is null ||
            string.IsNullOrWhiteSpace(credentials.UserId) ||
            string.IsNullOrWhiteSpace(credentials.CUserId) ||
            string.IsNullOrWhiteSpace(credentials.ServiceToken) ||
            string.IsNullOrWhiteSpace(credentials.Ssecurity) ||
            string.IsNullOrWhiteSpace(credentials.Region))
            return false;

        try
        {
            var ssecurity = credentials.GetSsecurityBytes();
            CryptographicOperations.ZeroMemory(ssecurity);
            return true;
        }
        catch (Exception exception) when (exception is InvalidOperationException or FormatException)
        {
            return false;
        }
    }
}