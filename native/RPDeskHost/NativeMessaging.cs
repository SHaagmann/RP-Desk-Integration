using System.Buffers.Binary;
using System.Text.Json;

internal static class NativeMessaging
{
    internal const int Limit = 65536;

    internal static async Task<byte[]> Read(Stream input, CancellationToken token)
    {
        byte[] header = new byte[4];
        await input.ReadExactlyAsync(header, token);
        int size = BinaryPrimitives.ReadInt32LittleEndian(header);
        if (size is <= 0 or > Limit) throw new InvalidDataException();
        byte[] body = new byte[size];
        await input.ReadExactlyAsync(body, token);
        using var json = JsonDocument.Parse(body, new JsonDocumentOptions { MaxDepth = 12 });
        if (json.RootElement.ValueKind != JsonValueKind.Object) throw new InvalidDataException();
        return body;
    }

    internal static async Task Write(Stream output, byte[] body, CancellationToken token)
    {
        if (body.Length is <= 0 or > Limit) throw new InvalidDataException();
        byte[] header = new byte[4];
        BinaryPrimitives.WriteInt32LittleEndian(header, body.Length);
        await output.WriteAsync(header, token);
        await output.WriteAsync(body, token);
        await output.FlushAsync(token);
    }
}
