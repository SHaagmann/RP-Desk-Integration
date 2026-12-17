import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
if (!process.argv[2]) throw Error("Pfad zum RPHub-Checkout fehlt.");
const cwd = resolve(process.argv[2]);
const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
const files = {
  "extension/protocol.js": "js/desk-protocol.js",
  "rphub/js/integration.js": "js/integration.js",
  "tests/fixtures/v1.json": "tests/desk-v1.json",
  "rphub/tests/integration.test.cjs": "tests/integration.test.cjs",
};
if (git("rev-parse", "HEAD") !== "60e2ca64c41b61b518e15d434d9cc22e9ef3c4fa" || git("status", "--porcelain"))
  throw Error("Sauberen RPHub-Checkout 60e2ca64 verwenden.");
for (const [input, output] of Object.entries(files)) {
  if (!existsSync(resolve(root, input)) || existsSync(resolve(cwd, output))) throw Error(output);
}
const patch = resolve(root, "rphub/adapter.patch");
git("apply", "--check", patch);
git("apply", patch);
for (const [input, output] of Object.entries(files)) copyFileSync(resolve(root, input), resolve(cwd, output));
