using System.IO.Pipes;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Runtime.Versioning;

internal static class PipeTransport
{
    [SupportedOSPlatform("windows")]
    internal static async Task<PipeStream> Connect(bool plugin, CancellationToken token)
    {
        using var user = WindowsIdentity.GetCurrent();
        var name = "RPDesk-v1-" + (user.User?.Value ?? throw new UnauthorizedAccessException());
        const PipeOptions flags = PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly;
        if (plugin)
        {
            var server = new NamedPipeServerStream(name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte,
                flags | PipeOptions.FirstPipeInstance, 65536, 65536);
            await server.WaitForConnectionAsync(token);
            return server;
        }
        var client = new NamedPipeClientStream(".", name, PipeDirection.InOut, flags, TokenImpersonationLevel.Identification);
        await client.ConnectAsync(3000, token);
        return client;
    }

    // Both endpoints contribute a fresh nonce and sign with distinct role bytes.
    internal static async Task Authenticate(Stream pipe, byte[] key, bool plugin, CancellationToken token)
    {
        byte[] own = RandomNumberGenerator.GetBytes(32), peer = new byte[32];
        // Unbuffered Windows pipes may wait for a reader before completing a write.
        if (plugin) await pipe.WriteAsync(own, token);
        await pipe.ReadExactlyAsync(peer, token);
        if (!plugin) await pipe.WriteAsync(own, token);
        byte[] proof = HMACSHA256.HashData(key.AsSpan(), [(byte)(plugin ? 1 : 2), ..own, ..peer]);
        if (!plugin) await pipe.WriteAsync(proof, token);
        byte[] expected = HMACSHA256.HashData(key.AsSpan(), [(byte)(plugin ? 2 : 1), ..peer, ..own]);
        byte[] response = new byte[32];
        await pipe.ReadExactlyAsync(response, token);
        if (plugin) await pipe.WriteAsync(proof, token);
        if (!CryptographicOperations.FixedTimeEquals(response, expected)) throw new UnauthorizedAccessException();
    }
}
