using System.Security.Cryptography;
using System.Text;

const string Origin = "chrome-extension://djlcabfjgfahjmlfgmebadpibdoanimd/";
if (!OperatingSystem.IsWindows() || args.Length == 0) return 1;
byte[]? key = null;
try
{
    switch (args[0])
    {
        case "--pair": Pairing.Create(false); return 0;
        case "--rotate": Pairing.Create(true); return 0;
        case "--forget": Pairing.Delete(); return 0;
        case "--check": key = Pairing.Load(); return 0;
        case "--plugin": case Origin: break;
        default: return 1;
    }
    bool plugin = args[0] == "--plugin";
    key = Pairing.Load();
    using var lifetime = new CancellationTokenSource();
    var token = lifetime.Token;
    using Stream input = Console.OpenStandardInput(), output = Console.OpenStandardOutput();
    // Exit even if the parent closes stdin while we are waiting for the browser.
    var first = Task.Run(() => NativeMessaging.Read(input, token), token);
    var connecting = PipeTransport.Connect(plugin, token);
    if (await Task.WhenAny(first, connecting) == first && !first.IsCompletedSuccessfully) return 1;
    using var pipe = await connecting;
    lifetime.CancelAfter(5000);
    await PipeTransport.Authenticate(pipe, key, plugin, token);
    lifetime.CancelAfter(Timeout.Infinite);
    if (plugin) await NativeMessaging.Write(output, Encoding.UTF8.GetBytes("{\"signal\":\"ready\"}"), token);

    async Task Relay(Stream from, Stream to, Task<byte[]>? pending = null)
    {
        while (!token.IsCancellationRequested)
        {
            var frame = await (pending ?? NativeMessaging.Read(from, token));
            pending = null;
            if (!OperatingSystem.IsWindows()) throw new PlatformNotSupportedException();
            Pairing.Check(key);
            await NativeMessaging.Write(to, frame, token);
        }
    }

    Task done = await Task.WhenAny(Task.Run(() => Relay(input, pipe, first), token),
        Task.Run(() => Relay(pipe, output), token));
    await done;
    return 0;
}
catch (EndOfStreamException) { return 0; }
catch (Exception)
{
    Console.Error.WriteLine("RP Desk: Verbindung oder Kopplung fehlgeschlagen.");
    return 2;
}
finally { if (key != null) CryptographicOperations.ZeroMemory(key); }
