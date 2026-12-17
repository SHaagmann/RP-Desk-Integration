import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = "dist/RP-Desk";
mkdirSync(join(out, "host"), { recursive: true });
for (const file of ["README.md", "docs", "extension", "rphub", "tests/fixtures", "scripts/apply-rphub.mjs"]) {
  cpSync(file, join(out, file), { recursive: true });
}
for (const name of ["install-host.ps1", "uninstall-host.ps1"])
  copyFileSync(join("scripts", name), join(out, name));
const sdk = execFileSync("dotnet", ["--list-runtimes"], { encoding: "utf8" })
  .split(/\r?\n/)
  .filter((line) => line.startsWith("Microsoft.NETCore.App 10."))
  .at(-1);
if (!sdk) throw Error(".NET 10 SDK required");
const packages =
  process.env.NUGET_PACKAGES ||
  execFileSync("dotnet", ["nuget", "locals", "global-packages", "--list"], { encoding: "utf8" })
    .trim()
    .replace(/^[^:]+: /, "");
const dir = join(packages, "microsoft.netcore.app.runtime.win-x64", sdk.split(" ")[1]);
for (const name of ["LICENSE.TXT", "THIRD-PARTY-NOTICES.TXT"]) {
  const runtime = sdk.match(/\[(.*)\]/)?.[1];
  const bundled = join(runtime, "..", "..", name === "LICENSE.TXT" ? "LICENSE.txt" : "ThirdPartyNotices.txt");
  const source = existsSync(join(dir, name)) ? join(dir, name) : bundled;
  if (!existsSync(source)) throw Error(`Missing notice: ${source}`);
  copyFileSync(source, join(out, "host", name));
}
const sums = [];
for (const file of ["com.shaagmann.rp-desk.streamDeckPlugin", "host/RPDeskHost.exe"]) {
  const source = join("dist", file);
  copyFileSync(source, join(out, file));
  sums.push(`${createHash("sha256").update(readFileSync(source)).digest("hex")}  ${file}`);
}
writeFileSync(join(out, "SHA256SUMS.txt"), `${sums.join("\n")}\n`);
