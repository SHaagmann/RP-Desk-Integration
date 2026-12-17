import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const root = "com.shaagmann.rp-desk.sdPlugin";
await mkdir("dist", { recursive: true });
await build({
  entryPoints: ["src/plugin.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node24",
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
  outfile: `${root}/bin/plugin.js`,
});
await writeFile(`${root}/bin/package.json`, '{"type":"module"}\n');
const notices = [];
for (const pkg of ["@elgato/streamdeck", "@elgato/utils", "@streamdeck/core", "ws"]) {
  const license = await readFile(`node_modules/${pkg}/LICENSE`, "utf8");
  notices.push(`${pkg}\n\n${license}`);
}
await writeFile(`${root}/bin/THIRD-PARTY.txt`, notices.join("\n\n"));
