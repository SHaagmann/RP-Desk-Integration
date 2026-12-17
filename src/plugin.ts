import streamDeck, {
  type DidReceiveSettingsEvent,
  type KeyAction,
  type KeyDownEvent,
  SingletonAction,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import {
  DutyTimer,
  feedback,
  type Kind,
  labels,
  names,
  resolve,
  type Settings,
  settings,
  title,
} from "./actions/catalog.js";
import { PipeClient } from "./bridge/pipe-client.js";
import { wire } from "./bridge/protocol.js";
import type { Result } from "./bridge/snapshot-store.js";

streamDeck.logger.setLevel("error");
const bridge = new PipeClient();
const { store } = bridge;
const timer = new DutyTimer();
const uuid = "com.shaagmann.rp-desk";
const help = "https://github.com/SHaagmann/RP-Desk-Integration#einrichtung";
type Key = {
  action: KeyAction<Settings>;
  kind: Kind;
  config?: Settings;
  last?: string;
  flash?: { text: string; until: number };
};
const keys = new Map<string, Key>();

function text(key: Key, now: number) {
  const { kind, config, flash } = key;
  if (flash && now < flash.until) return flash.text;
  if (kind === "open-desk") return "RP Desk\nöffnen";
  if (kind === "duty-timer") return timer.display(now);
  const data = store.active;
  const status = labels[store.status];
  if (kind === "bridge-status" || !data) {
    const time = store.snapshot?.observedAt;
    return time
      ? `${status}\n${new Date(time).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`
      : status;
  }
  return title(kind, config, data, now);
}
function render() {
  const now = Date.now();
  for (const key of keys.values()) {
    const value = text(key, now);
    if (value === key.last) continue;
    key.last = value;
    void key.action.setTitle(value).catch(() => {
      key.last = undefined;
    });
  }
}
async function press(kind: Kind, config?: Settings): Promise<Result> {
  if (kind === "open-desk") {
    const { site } = await streamDeck.settings.getGlobalSettings();
    const url = site === undefined ? wire.sites[0] : wire.siteOf(site);
    if (!url) return "invalid_input";
    await streamDeck.system.openUrl(url);
    return "ok";
  }
  if (kind === "bridge-status") {
    await streamDeck.system.openUrl(help);
    return "ok";
  }
  if (kind === "duty-timer") {
    timer.toggle(Date.now());
    return "ok";
  }
  const data = store.active;
  if (!data) return "not_connected";
  const cmd = resolve(kind, config, data);
  return typeof cmd === "string" ? cmd : store.execute(cmd);
}
class DeskKey extends SingletonAction<Settings> {
  override readonly manifestId: string;
  constructor(private kind: Kind) {
    super();
    this.manifestId = `${uuid}.${kind}`;
  }
  override onWillAppear(ev: WillAppearEvent<Settings>) {
    if (!ev.action.isKey()) return;
    keys.set(ev.action.id, { action: ev.action, kind: this.kind, config: settings(ev.payload.settings) });
    render();
  }
  override onWillDisappear(ev: WillDisappearEvent<Settings>) {
    keys.delete(ev.action.id);
  }
  override onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>) {
    const key = keys.get(ev.action.id);
    if (key) {
      key.config = settings(ev.payload.settings);
      render();
    }
  }
  override async onKeyDown(ev: KeyDownEvent<Settings>) {
    const result = await press(this.kind, settings(ev.payload.settings)).catch(
      () => "not_connected" as const,
    );
    const key = keys.get(ev.action.id);
    if (key && result !== "ok") key.flash = { text: feedback[result], until: Date.now() + 2500 };
    if (result === "ok" && (this.kind === "timeline-marker" || this.kind === "template-copy"))
      await ev.action.showOk();
    render();
  }
}
for (const kind of Object.keys(names) as Kind[]) streamDeck.actions.registerAction(new DeskKey(kind));

streamDeck.ui.onSendToPlugin(async (ev) => {
  const payload = ev.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return;
  if (payload.op === "setSite" && typeof payload.site === "string" && wire.sites.includes(payload.site)) {
    await streamDeck.settings.setGlobalSettings({ site: payload.site });
  } else if (payload.op !== "inspect") return;
  const globals = await streamDeck.settings.getGlobalSettings();
  inspectorSite = wire.siteOf(globals.site) ?? wire.sites[0] ?? "";
  await updateInspector(true);
});
let inspectorSite = "";
let inspectorState = "";
async function updateInspector(force = false) {
  const action = streamDeck.ui.action;
  if (!action || !inspectorSite) return;
  const data = store.active;
  const signature = [action.id, store.status, data?.instanceId, data?.revision].join("/");
  if (!force && signature === inspectorState) return;
  inspectorState = signature;
  await streamDeck.ui.sendToPropertyInspector({
    status: labels[store.status],
    instance: data?.instanceId.slice(0, 8) ?? "",
    site: inspectorSite,
    sites: wire.sites,
    characters: data?.characters ?? [],
    active: data?.activeCharacterId ?? null,
    modules: data?.visibleModules ?? [],
    cases: data?.choices?.cases ?? [],
    snippets: data?.choices?.snippets ?? [],
    inventory: data?.choices?.inventory.map((i) => i.id) ?? [],
  });
}
const scheduler = setInterval(() => {
  bridge.tick();
  void updateInspector().catch(() => {
    inspectorState = "";
  });
  render();
}, 250);
function shutdown() {
  clearInterval(scheduler);
  bridge.close();
}
process.once("exit", shutdown);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    shutdown();
    process.exit(0);
  });
void streamDeck.connect();
