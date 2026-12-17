import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DutyTimer, names, remaining, resolve, settings, title } from "../src/actions/catalog.js";
import { Decoder, frame } from "../src/bridge/pipe-client.js";
import { type Outgoing, type Snapshot, wire } from "../src/bridge/protocol.js";
import { SnapshotStore } from "../src/bridge/snapshot-store.js";

const { snapshot, request, ack } = JSON.parse(readFileSync("tests/fixtures/v1.json", "utf8"));
const current: Snapshot = snapshot;
const marker = { command: "addTimelineEvent", payload: { label: "Dienstbeginn" } } as const;
function connection() {
  let now = 0;
  const sent: Outgoing[] = [];
  const store = new SnapshotStore(
    (value) => {
      sent.push(value);
      return true;
    },
    () => now,
  );
  const advance = (ms: number) => {
    now += ms;
    store.tick();
  };
  store.ready();
  store.receive(current);
  return { sent, store, advance };
}

describe("v1", () => {
  it("validates the shared fixtures and rejects undeclared fields and commands", () => {
    expect(wire.request(request) && wire.ack(ack) && wire.snapshot(snapshot)).toBe(true);
    for (const payload of [{}, { label: " " }, { label: "a".repeat(121) }, { label: "a", extra: 1 }, null]) {
      expect(wire.request({ ...request, payload })).toBe(false);
    }
    expect(wire.request({ ...request, command: "__proto__" })).toBe(false);
    expect(wire.request({ ...request, command: "navigate", payload: { moduleId: "statev" } })).toBe(false);
    expect(wire.ack({ ...ack, ok: false })).toBe(false);
    expect(wire.snapshot({ ...snapshot, visibleModules: [] })).toBe(false);
    expect(wire.snapshot({ ...snapshot, statev: {} })).toBe(false);
    expect(
      wire.snapshot({ ...snapshot, characters: Array(1000).fill({ id: "a", name: "a".repeat(75) }) }),
    ).toBe(false);
  });
  it("only recognises the configured site paths", () => {
    for (const site of wire.sites) expect(wire.siteOf(`${site}index.html?test`)).toBe(site);
    for (const url of [
      "https://shaagmann.github.io/Other/",
      "https://shaagmann.github.io.evil/RPHub/",
      "file:///RPHub/",
      "http://localhost:9000/",
      "javascript:alert(1)",
      "https://user@shaagmann.github.io/RPHub/",
    ])
      expect(wire.siteOf(url)).toBeUndefined();
  });
  it("matches the manifest key with both host origin checks", () => {
    const { key } = JSON.parse(readFileSync("extension/manifest.json", "utf8"));
    const id = createHash("sha256")
      .update(Buffer.from(key, "base64"))
      .digest("hex")
      .slice(0, 32)
      .replace(/./g, (d) => String.fromCharCode(97 + Number.parseInt(d, 16)));
    for (const file of ["scripts/install-host.ps1", "native/RPDeskHost/Program.cs"])
      expect(readFileSync(file, "utf8")).toContain(`chrome-extension://${id}/`);
  });
  it("handles split and joined frames and refuses corrupt lengths and UTF-8", () => {
    const decoder = new Decoder();
    const data = Buffer.concat([frame({ label: "Ü" }), frame(ack)]);
    const values: unknown[] = [];
    for (const chunk of [data.subarray(0, 3), data.subarray(3, 8), data.subarray(8)])
      decoder.push(chunk, (v) => values.push(v));
    expect(values).toEqual([{ label: "Ü" }, ack]);
    for (const bytes of [
      [0, 0, 0, 0],
      [1, 0, 1, 0],
      [1, 0, 0, 0, 255],
      [1, 0, 0, 0, 123],
    ]) {
      expect(() => new Decoder().push(Buffer.from(bytes), () => {})).toThrow();
    }
    expect(() => frame("x".repeat(65536))).toThrow();
  });
});

describe("one live session", () => {
  it("does not replay a lost ACK, blocks concurrent writes and waits for resync", async () => {
    const { store, sent, advance } = connection();
    const result = store.execute(marker);
    expect(await store.execute(marker)).toBe("conflict");
    advance(5000);
    expect(await result).toBe("timeout");
    expect(store.status).toBe("uncertain");
    expect(await store.execute(marker)).toBe("not_connected");
    expect(sent.filter((m) => "command" in m)).toHaveLength(1);
    store.receive(snapshot);
    expect(store.active).toEqual(snapshot);
  });
  it("correlates ACKs and rejects old snapshots", async () => {
    const { store, sent } = connection();
    const result = store.execute(marker);
    const event = sent.at(-1);
    if (!event || !("requestId" in event)) throw Error();
    store.receive(ack);
    expect(await store.execute(marker)).toBe("conflict");
    store.receive({ ...ack, requestId: event.requestId });
    expect(await result).toBe("ok");
    store.receive(snapshot);
    expect(store.active).toBeUndefined();
    store.receive({ ...snapshot, revision: 5 });
    expect(store.active?.revision).toBe(5);
  });
  it("drops revoked and expired data and never queues offline actions", async () => {
    const { store, sent, advance } = connection();
    advance(5000);
    expect(sent.filter((m) => "signal" in m)).toHaveLength(2);
    advance(10000);
    expect(store.status).toBe("stale");
    expect(await store.execute(marker)).toBe("not_connected");
    advance(15000);
    expect(store.snapshot).toBeUndefined();
    store.receive(snapshot);
    store.receive({ signal: "revoked" });
    expect(store.snapshot).toBeUndefined();
    store.disconnected();
    store.receive(snapshot);
    expect(store.active).toBeUndefined();
  });
  it("aborts a pending action if the selected tab changes", async () => {
    const { store } = connection();
    const result = store.execute(marker);
    store.receive({ ...snapshot, instanceId: "other" });
    expect(await result).toBe("conflict");
  });
});

describe("keys", () => {
  it("matches every manifest action exactly once", () => {
    const manifest = JSON.parse(readFileSync("com.shaagmann.rp-desk.sdPlugin/manifest.json", "utf8"));
    expect(manifest.Actions.map((a: { UUID: string }) => a.UUID)).toEqual(
      Object.keys(names).map((k) => `${manifest.UUID}.${k}`),
    );
  });
  it("respects bindings and module permissions without implicit switching", () => {
    expect(settings({ binding: 42 })).toBeUndefined();
    expect(resolve("timeline-marker", { binding: "aj", label: "test" }, current)).toBe("character_changed");
    expect(resolve("timeline-marker", {}, current)).toBe("invalid_input");
    expect(resolve("timeline-marker", { label: "Dienstbeginn" }, current)).toEqual(marker);
    expect(resolve("character-switch", { target: "aj" }, current)).toEqual({
      command: "switchCharacter",
      payload: { targetCharacterId: "aj" },
    });
    expect(resolve("quick-note", {}, current)).toBe("hidden_module");
    expect(resolve("case-shortcut", { entityId: "a" }, current)).toEqual({
      command: "openCase",
      payload: { entityId: "a" },
    });
  });
  it("distinguishes empty, zero, overdue and character scoped summaries", () => {
    expect(title("task-counter", {}, current, 0)).toBe("0\nAufgaben");
    expect(title("open-cases", {}, { ...current, summary: { ...current.summary, openCases: null } }, 0)).toBe(
      "–\nAkten",
    );
    expect(remaining("2026-12-17T17:14:00Z", Date.parse(current.observedAt))).toBe("Frist\n2h 14m");
    expect(remaining("2026-12-17T14:59:00Z", Date.parse(current.observedAt))).toMatch(/Überfällig/);
    const data = {
      ...current,
      visibleModules: ["minigolf", "inventory", "leases"],
      choices: {
        cases: [],
        snippets: [],
        inventory: [{ id: "one", quantity: 20 }],
        hole: 3,
        lease: { due: "2026-12-17", amount: 5000 },
      },
    };
    expect(title("minigolf", {}, data, 0)).toBe("Bahn\n3");
    expect(title("inventory-count", { entityId: "one" }, data, 0)).toContain("20 Stk.");
    expect(title("lease-summary", {}, data, 0)).toContain("5.000 $");
  });
  it("pauses the local timer independently", () => {
    const timer = new DutyTimer();
    timer.toggle(0);
    timer.toggle(61000);
    timer.toggle(62000);
    expect(timer.display(63000)).toBe("Dienst\n00:01:02");
  });
});
