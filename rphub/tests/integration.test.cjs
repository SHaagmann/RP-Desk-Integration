const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { readFileSync } = require("node:fs");
const fixture = require("./desk-v1.json");

async function tab() {
  const sent = [],
    events = {},
    form = {
      addEventListener(key, fn) {
        events[key] = fn;
      },
      querySelector() {
        return {};
      },
    };
  const el = {
    style: {},
    prepend() {},
    querySelector() {
      return form;
    },
    addEventListener() {},
  };
  const location = new URL("http://localhost:4173/");
  let raw = null;
  const c = vm.createContext({
    location,
    crypto,
    URL,
    TextEncoder,
    console,
    structuredClone,
    navigator: { locks: navigator.locks },
    setTimeout() {},
    clearTimeout() {},
    localStorage: {
      getItem: () => raw,
      setItem: (_, s) => {
        raw = s;
      },
    },
    document: {
      querySelector: (s) => (s === "dialog[open]" ? null : el),
      createElement: () => el,
      querySelectorAll: () => [],
      addEventListener() {},
    },
    postMessage: ({ message }) => sent.push(message),
    addEventListener: (key, fn) => {
      events[key] = fn;
    },
    FormData: class {
      getAll(k) {
        return k === "profiles" ? ["ryo", "aj"] : ["cases", "tasks", "characters", "timeline", "deadlines"];
      }
    },
  });
  vm.runInContext("window=globalThis", c);
  for (const file of ["core", "desk-protocol", "integration"])
    vm.runInContext(readFileSync("js/" + file + ".js", "utf8"), c);
  const api = c.RPDesk,
    adapter = c.RPDeskIntegration;
  const { db, ui } = api;
  db.characters = structuredClone(fixture.snapshot.characters);
  db.tasks = [
    { id: "t1", charId: "ryo", done: true },
    { id: "t2", charId: "aj", done: false },
  ];
  ui.charId = "ryo";
  ui.page = "settings";
  for (const status of ["Offen", "Archiviert", "Abgeschlossen"]) api.createEntity("case", "ryo", { status });
  api.createEntity("case", "aj", { status: "Offen" });
  api.createEntity("deadline", "ryo", { status: "done", dueAt: "2025-01-01" });
  api.createEntity("deadline", "ryo", { status: "open", dueAt: "2026-12-17T17:00:00+01:00" });
  c.statev = { key: "SHOULD_NEVER_LEAVE", data: "SHOULD_NEVER_LEAVE" };
  adapter.register({
    switchCharacter(id) {
      ui.charId = id;
      adapter.rendered();
    },
    setPage(k) {
      ui.page = k;
      adapter.rendered();
    },
  });
  adapter.rendered();
  await api.persist();
  const send = (message, origin = location.origin) =>
    events.message({
      source: c.window,
      origin,
      data: { channel: "rp-desk-v1", direction: "toDesk", message },
    });
  const ping = () => send({ signal: "ping" });
  await ping();
  assert.equal(sent.at(-1).signal, "revoked");
  events.submit({ preventDefault() {} });
  const snapshot = () => sent.findLast((s) => s.protocol === 1);
  const request = (values = {}) => ({
    ...fixture.request,
    instanceId: snapshot().instanceId,
    expectedRevision: snapshot().revision,
    ...values,
  });
  const ack = () => sent.findLast((s) => s.requestId);
  return { c, api, send, ping, snapshot, request, ack, sent, stored: () => JSON.parse(raw) };
}
test("V1 fixtures, scoped visibility, statuses, privacy and save update", async () => {
  const { c, api, snapshot, ping, sent } = await tab();
  for (const kind of ["snapshot", "request", "ack"]) assert.equal(c.RPDeskWire[kind](fixture[kind]), true);
  assert.equal(snapshot().summary.openCases, 1);
  assert.equal(snapshot().summary.openTasks, 0);
  assert.equal(snapshot().summary.nextDeadline.dueAt, fixture.snapshot.summary.nextDeadline.dueAt);
  api.db.tasks[0].done = false;
  await api.persist();
  await ping();
  assert.equal(snapshot().summary.openTasks, 1);
  assert.doesNotMatch(JSON.stringify(sent), /SHOULD_NEVER_LEAVE|Archiviert|statev/);
});
test("A replay or a foreign origin cannot write a second marker", async () => {
  const { api, send, request, ack, stored } = await tab();
  const r = request();
  await send(r, "https://invalid.example");
  assert.equal(api.db.timeline.length, 0);
  await send(r);
  assert.equal(ack().ok, true);
  await send(r);
  assert.equal(ack().error, "conflict");
  assert.equal(stored().timeline.length, 1);
  assert.equal(stored().timeline[0].charId, "ryo");
  assert.equal(stored().timeline[0].title, r.payload.label);
  assert.match(stored().timeline[0].at, /^\d{4}-/);
  assert.equal(stored().schemaVersion, 4);
  assert.equal(stored().version, 1);
  assert.equal(api.validImport(stored()), true);
  assert.doesNotMatch(JSON.stringify(stored()), /instanceId|Stream Deck|requestId/);
});
test("Revoked modules, stale revision, wrong profile and foreign case", async () => {
  const { api, send, snapshot, request, ack, ping } = await tab();
  await send(
    request({
      command: "openCase",
      payload: { entityId: api.db.entities.find((e) => e.charId === "aj").id },
    }),
  );
  assert.equal(ack().error, "invalid_input");
  api.char().hiddenTools = ["cases", "timeline"];
  await ping();
  assert.equal(snapshot().summary.openCases, null);
  await send(request({ requestId: "m2" }));
  assert.equal(ack().error, "hidden_module");
  await send(request({ requestId: "m3", expectedRevision: 0 }));
  assert.equal(ack().error, "conflict");
  await send(request({ requestId: "s", command: "switchCharacter", payload: { targetCharacterId: "aj" } }));
  assert.equal(snapshot().activeCharacterId, "aj");
  await send(request({ requestId: "m4" }));
  assert.equal(ack().error, "character_changed");
  assert.equal(api.db.timeline.length, 0);
});
test("Quota and competing tab never leave a phantom marker", async () => {
  for (const stale of [false, true]) {
    const { c, api, send, request, ack, stored } = await tab();
    if (stale) c.localStorage.setItem("rp-desk-data-v1", '{"other":true}');
    else
      c.localStorage.setItem = () => {
        throw Error("QuotaExceeded");
      };
    await send(request());
    assert.equal(ack().error, stale ? "conflict" : "save_failed");
    assert.equal(api.db.timeline.length, 0);
    assert.equal(
      api.db.entities.some((e) => e.fields.legacyCollection === "timeline"),
      false,
    );
    if (stale) assert.equal(stored().other, true);
  }
});
