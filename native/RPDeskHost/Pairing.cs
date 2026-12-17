using System.Runtime.Versioning;
using System.Security.Cryptography;

[SupportedOSPlatform("windows")]
internal static class Pairing
{
    private static readonly string Folder = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RPDesk");
    private static readonly string FileName = Path.Combine(Folder, "pairing.dpapi");

    internal static void Create(bool rotate)
    {
        Directory.CreateDirectory(Folder);
        byte[] key = RandomNumberGenerator.GetBytes(32);
        try
        {
            var blob = ProtectedData.Protect(key, null, DataProtectionScope.CurrentUser);
            string temp = Path.Combine(Folder, Path.GetRandomFileName());
            File.WriteAllBytes(temp, blob);
            try
            {
                if (rotate && File.Exists(FileName))
                    File.Replace(temp, FileName, FileName + "." + Guid.NewGuid() + ".bak");
                else File.Move(temp, FileName);
            }
            finally { File.Delete(temp); }
        }
        finally { CryptographicOperations.ZeroMemory(key); }
    }

    internal static void Delete()
    {
        File.Delete(FileName);
        if (Directory.Exists(Folder))
            foreach (var file in Directory.EnumerateFiles(Folder, "pairing.dpapi.*.bak"))
                File.Delete(file);
    }

    internal static byte[] Load()
    {
        if (new FileInfo(FileName).Length is < 32 or > 4096) throw new InvalidDataException();
        var key = ProtectedData.Unprotect(File.ReadAllBytes(FileName), null, DataProtectionScope.CurrentUser);
        if (key.Length != 32) throw new InvalidDataException();
        return key;
    }

    internal static void Check(byte[] expected)
    {
        var current = Load();
        try
        {
            if (!CryptographicOperations.FixedTimeEquals(current, expected)) throw new UnauthorizedAccessException();
        }
        finally { CryptographicOperations.ZeroMemory(current); }
    }
}
