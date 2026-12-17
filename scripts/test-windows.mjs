// Use only a disposable GitHub-hosted Windows runner. Never replace an existing pairing.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

if (
  process.platform !== "win32" ||
  process.env.GITHUB_ACTIONS !== "true" ||
  process.env.RUNNER_ENVIRONMENT !== "github-hosted"
)
  throw Error("Requires a disposable Windows runner.");
const exe = resolve("dist/host/RPDeskHost.exe");
const fixture = JSON.parse(readFileSync("tests/fixtures/v1.json", "utf8"));
const exec = (arg) => spawnSync(exe, [arg], { timeout: 10000 }).status;
const children = [];
function endpoint(arg) {
  const child = spawn(exe, [arg], { stdio: ["pipe", "pipe", "inherit"] });
  children.push(child);
  let buffer = Buffer.alloc(0);
  child.stdout.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
  });
  return {
    send(value) {
      const b = Buffer.from(JSON.stringify(value));
      const header = Buffer.alloc(4);
      header.writeUInt32LE(b.length);
      child.stdin.write(Buffer.concat([header, b]));
    },
    async read() {
      for (let i = 0; i < 200; i++) {
        if (buffer.length >= 4 && buffer.length >= buffer.readUInt32LE() + 4) {
          const n = buffer.readUInt32LE();
          const value = JSON.parse(buffer.subarray(4, n + 4));
          buffer = buffer.subarray(4 + n);
          return value;
        }
        if (child.exitCode !== null) throw Error(`Host exited: ${child.exitCode}`);
        await wait(50);
      }
      throw Error("No response");
    },
  };
}
assert.equal(exec("--pair"), 0);
try {
  assert.equal(exec("--check"), 0);
  assert.equal(exec("chrome-extension://invalid/"), 1);
  const plugin = endpoint("--plugin");
  const browser = endpoint("chrome-extension://djlcabfjgfahjmlfgmebadpibdoanimd/");
  assert.deepEqual(await plugin.read(), { signal: "ready" });
  browser.send(fixture.snapshot);
  assert.deepEqual(await plugin.read(), fixture.snapshot);
  plugin.send(fixture.request);
  assert.deepEqual(await browser.read(), fixture.request);
  browser.send(fixture.ack);
  assert.deepEqual(await plugin.read(), fixture.ack);
  assert.equal(exec("--rotate"), 0);
  const stopped = once(children[0], "exit", { signal: AbortSignal.timeout(10000) });
  plugin.send({ signal: "ping" });
  await stopped;
  console.log("DPAPI, rotation and bidirectional Windows transport OK");
} finally {
  for (const child of children) child.kill();
  assert.equal(exec("--forget"), 0);
}
