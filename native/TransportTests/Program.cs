using System.IO.Pipes;
using System.Security.Cryptography;
using System.Text.Json;

using var timeout = new CancellationTokenSource(10000);
var token = timeout.Token;
using var io = new MemoryStream();
await NativeMessaging.Write(io, "{}"u8.ToArray(), token);
if (!io.ToArray().SequenceEqual(new byte[] { 2, 0, 0, 0, 123, 125 })) throw new Exception("prefix");
io.Position = 0;
await NativeMessaging.Read(io, token);
foreach (byte[] bytes in new byte[][] {
    [1, 0, 1, 0], [0, 0, 0, 0], [0, 0], [2, 0, 0, 0, 123], [1, 0, 0, 0, 33], [2, 0, 0, 0, 91, 93] })
{
    try
    {
        await NativeMessaging.Read(new MemoryStream(bytes), token);
        throw new Exception("bad frame");
    }
    catch (Exception e) when (e is InvalidDataException or EndOfStreamException or JsonException) {}
}
Console.WriteLine("Framing OK");
foreach (var match in new[] { true, false })
{
    string name = Guid.NewGuid().ToString();
    using var server = new NamedPipeServerStream(name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte,
        PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
    using var client = new NamedPipeClientStream(".", name, PipeDirection.InOut, PipeOptions.Asynchronous);
    await Task.WhenAll(server.WaitForConnectionAsync(token), client.ConnectAsync(token));
    var key = RandomNumberGenerator.GetBytes(32);
    try
    {
        await Task.WhenAll(PipeTransport.Authenticate(server, key, true, token),
            PipeTransport.Authenticate(client, match ? key : RandomNumberGenerator.GetBytes(32), false, token));
        if (!match) throw new Exception("Mismatch was accepted");
    }
    catch (UnauthorizedAccessException) when (!match) {}
}
Console.WriteLine("Mutual pipe authentication OK");
