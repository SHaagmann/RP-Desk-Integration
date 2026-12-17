import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";
import fixture from "./fixtures/v1.json";

function event() {
  const listeners = [];
  return {
    addListener: (fn) => listeners.push(fn),
    emit: (...args) => {
      for (const fn of listeners) fn(...args);
    },
  };
}
function port(sender) {
  return {
    sender,
    name: "desk-v1",
    postMessage: vi.fn(),
    disconnect: vi.fn(),
    onDisconnect: event(),
    onMessage: event(),
  };
}
const script = (name) => readFileSync(`extension/${name}.js`, "utf8");
const location = new URL("http://localhost:4173/");
const sender = { id: "test", tab: { id: 3 }, documentId: "doc", frameId: 0, url: location.href };

it("accepts only the selected document, filters both directions and reconnects without replay", async () => {
  const hosts = [];
  let reconnect;
  const runtime = {
    id: "test",
    onConnect: event(),
    onMessage: event(),
    connectNative: () => {
      const p = port();
      hosts.push(p);
      return p;
    },
  };
  const get = async () => ({ selected: { id: 3, document: "doc" } });
  const chrome = {
    runtime,
    permissions: { onRemoved: event() },
    storage: { session: { get } },
    action: { setBadgeText: vi.fn() },
  };
  runInNewContext(`${script("protocol")}\n${script("service-worker")}`, {
    chrome,
    importScripts() {},
    URL,
    TextEncoder,
    clearTimeout() {},
    setTimeout(fn) {
      reconnect = fn;
    },
  });
  for (const props of [{ id: "other" }, { url: "https://invalid.example/" }, { frameId: 1 }]) {
    const bad = port({ ...sender, ...props });
    runtime.onConnect.emit(bad);
    expect(bad.disconnect).toHaveBeenCalled();
  }
  const other = port({ ...sender, documentId: "other" });
  runtime.onConnect.emit(other);
  await Promise.resolve();
  expect(other.postMessage).toHaveBeenCalledWith({ signal: "detach" });
  expect(hosts).toHaveLength(0);
  const selected = port(sender);
  runtime.onConnect.emit(selected);
  await Promise.resolve();
  hosts[0].onMessage.emit({ command: "unknown" });
  hosts[0].onMessage.emit(fixture.request);
  expect(selected.postMessage).toHaveBeenCalledExactlyOnceWith(fixture.request);
  selected.onMessage.emit({ ...fixture.snapshot, statev: "secret" });
  selected.onMessage.emit(fixture.snapshot);
  expect(hosts[0].postMessage).toHaveBeenCalledExactlyOnceWith(fixture.snapshot);
  hosts[0].onDisconnect.emit();
  reconnect();
  expect(hosts[1].postMessage).not.toHaveBeenCalled();
  selected.onDisconnect.emit();
  expect(hosts[1].disconnect).toHaveBeenCalled();
});
it("verifies the window, origin and schema in the isolated script", () => {
  const tab = port(sender);
  const listeners = {};
  const window = {
    addEventListener: (key, handler) => {
      listeners[key] = handler;
    },
    postMessage: vi.fn(),
  };
  window.top = window;
  const chrome = { runtime: { id: "test", connect: () => tab } };
  runInNewContext(`${script("protocol")}\n${script("content-script")}`, {
    chrome,
    window,
    location,
    URL,
    TextEncoder,
    clearTimeout() {},
    setTimeout() {},
  });
  const message = {
    origin: location.origin,
    source: window,
    data: { channel: "rp-desk-v1", direction: "fromDesk", message: fixture.snapshot },
  };
  listeners.message({ ...message, origin: "https://example.com" });
  listeners.message({ ...message, source: {} });
  listeners.message({ ...message, data: { ...message.data, message: fixture.request } });
  listeners.message(message);
  expect(tab.postMessage).toHaveBeenCalledExactlyOnceWith(fixture.snapshot);
  tab.onMessage.emit({ command: "unknown" });
  tab.onMessage.emit(fixture.request);
  expect(window.postMessage).toHaveBeenCalledExactlyOnceWith(
    { channel: "rp-desk-v1", direction: "toDesk", message: fixture.request },
    location.origin,
  );
});
