// Exercise the packaged entry point using only a loopback Stream Deck test double.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { WebSocketServer } from "ws";

const cwd = "com.shaagmann.rp-desk.sdPlugin";
const { Actions } = JSON.parse(readFileSync(`${cwd}/manifest.json`, "utf8"));
const server = new WebSocketServer({ host: "127.0.0.1", port: 0 });
await once(server, "listening");
const device = { id: "test", name: "Test", size: { rows: 4, columns: 4 }, type: 2 };
const info = {
  application: { version: "7.1.0.0", platform: "windows", language: "de" },
  devices: [device],
  plugin: { uuid: "com.shaagmann.rp-desk", version: "0.1.0.1" },
};
const child = spawn(
  process.execPath,
  [
    "bin/plugin.js",
    "-port",
    String(server.address().port),
    "-pluginUUID",
    "test-plugin",
    "-registerEvent",
    "registerPlugin",
    "-info",
    JSON.stringify(info),
  ],
  { cwd, stdio: "inherit", env: { ...process.env, LOCALAPPDATA: "" } },
);
const seen = [];
server.on("connection", (socket) => {
  const key = (event, action, index) =>
    socket.send(
      JSON.stringify({
        event,
        action: action.UUID,
        context: String(index),
        device: "test",
        payload: {
          settings: {},
          controller: "Keypad",
          coordinates: { column: index % 4, row: Math.floor(index / 4) },
        },
      }),
    );
  socket.on("message", (raw) => {
    const msg = JSON.parse(raw);
    seen.push(msg);
    if (msg.event === "registerPlugin") {
      for (const [i, action] of Actions.entries()) key("willAppear", action, i);
      key("keyDown", Actions[0], 0);
      key("keyDown", Actions[12], 12);
      key("propertyInspectorDidAppear", Actions[0], 0);
      socket.send(
        JSON.stringify({
          event: "sendToPlugin",
          context: "0",
          action: Actions[0].UUID,
          payload: { op: "inspect" },
        }),
      );
    }
    if (msg.event === "getGlobalSettings")
      socket.send(
        JSON.stringify({ event: "didReceiveGlobalSettings", id: msg.id, payload: { settings: {} } }),
      );
  });
});
try {
  for (let i = 0; i < 100 && !seen.some((m) => m.event === "sendToPropertyInspector"); i++) await wait(50);
  assert.equal(new Set(seen.filter((m) => m.event === "setTitle").map((m) => m.context)).size, 16);
  assert(seen.some((m) => m.event === "openUrl" && m.payload.url === "https://shaagmann.github.io/RPHub/"));
  assert(seen.some((m) => m.event === "setTitle" && m.payload.title.startsWith("Dienst")));
  assert(seen.some((m) => m.event === "sendToPropertyInspector" && m.payload.sites.length === 2));
  console.log("Stream Deck SDK loopback OK");
} finally {
  child.kill();
  for (const socket of server.clients) socket.terminate();
  server.close();
}
