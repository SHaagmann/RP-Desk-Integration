import { type Command, type Snapshot, wire } from "../bridge/protocol.js";
import type { Result, Status } from "../bridge/snapshot-store.js";

export const names = {
  "open-desk": "RP Desk öffnen",
  "module-shortcut": "Modul öffnen",
  "active-character": "Aktiver Charakter",
  "character-switch": "Charakter wechseln",
  "open-cases": "Offene Akten",
  "case-shortcut": "Akte öffnen",
  "task-counter": "Offene Aufgaben",
  "next-deadline": "Nächste Frist",
  "timeline-marker": "Zeitmarke",
  "quick-note": "Schnellnotiz",
  "template-copy": "Vorlage kopieren",
  "bridge-status": "Verbindung",
  "duty-timer": "Dienstzeit",
  "lease-summary": "Nächste Rate",
  "inventory-count": "Lagerbestand",
  minigolf: "Minigolf",
};
export type Kind = keyof typeof names;
export type Settings = {
  binding?: string;
  target?: string;
  moduleId?: string;
  entityId?: string;
  alias?: string;
  label?: string;
};
export const labels: Record<Status, string> = {
  loading: "Lädt …",
  offline: "Offline",
  setup: "Einrichten",
  live: "Verbunden",
  stale: "Veraltet",
  revoked: "Freigabe\nfehlt",
  conflict: "Konflikt",
  save_failed: "Speicher\nprüfen",
  uncertain: "Unklar",
  incompatible: "Adapter\nprüfen",
};
export const feedback: Record<Result, string> = {
  ok: "OK",
  unresolved: "Platzhalter\noffen",
  timeout: "Unklar",
  conflict: "Eingabe\nprüfen",
  save_failed: "Speicher\nprüfen",
  not_connected: "Offline",
  character_changed: "Char\nwechseln",
  invalid_input: "Einstellung\nprüfen",
  hidden_module: "Gesperrt",
};

const moduleByKey: Partial<Record<Kind, string>> = {
  "active-character": "characters",
  "character-switch": "characters",
  "open-cases": "cases",
  "case-shortcut": "cases",
  "task-counter": "tasks",
  "next-deadline": "deadlines",
  "timeline-marker": "timeline",
  "quick-note": "notes",
  "template-copy": "snippets",
  "lease-summary": "leases",
  "inventory-count": "inventory",
  minigolf: "minigolf",
};

export function settings(raw: unknown): Settings | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const s = raw as Settings;
  for (const item of [s.binding, s.target, s.entityId, s.moduleId])
    if (item !== undefined && item !== "" && !wire.id(item)) return;
  for (const item of [s.alias, s.label]) if (item !== undefined && item !== "" && !wire.label(item)) return;
  if (s.moduleId && !wire.modules.includes(s.moduleId)) return;
  return s;
}
export function resolve(kind: Kind, s: Settings | undefined, data: Snapshot): Command | Result {
  if (!s) return "invalid_input";
  if (!data.activeCharacterId || (s.binding && s.binding !== data.activeCharacterId))
    return "character_changed";
  const moduleId = kind === "module-shortcut" ? s.moduleId : moduleByKey[kind];
  if (!moduleId) return "invalid_input";
  if (!data.visibleModules.includes(moduleId)) return "hidden_module";
  switch (kind) {
    case "character-switch":
      return s.target && data.characters.some((c) => c.id === s.target)
        ? { command: "switchCharacter", payload: { targetCharacterId: s.target } }
        : "invalid_input";
    case "case-shortcut":
      return s.entityId ? { command: "openCase", payload: { entityId: s.entityId } } : "invalid_input";
    case "timeline-marker":
      return s.label ? { command: "addTimelineEvent", payload: { label: s.label } } : "invalid_input";
    case "quick-note":
      return { command: "openQuickNote", payload: {} };
    case "template-copy":
      return s.entityId ? { command: "getTemplate", payload: { templateId: s.entityId } } : "invalid_input";
    default:
      return { command: "navigate", payload: { moduleId } };
  }
}

export function remaining(due: string, now: number) {
  const minutes = Math.ceil(Math.abs(Date.parse(due) - now) / 60000);
  const prefix = Date.parse(due) < now ? "Überfällig" : "Frist";
  return `${prefix}\n${minutes >= 1440 ? `${Math.floor(minutes / 1440)}d ${Math.floor(minutes / 60) % 24}h` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`}`;
}
const short = (name: string) => (name.length > 10 ? `${name.slice(0, 9)}…` : name);
export function title(kind: Kind, s: Settings | undefined, data: Snapshot, now: number) {
  const command = resolve(kind, s, data);
  if (typeof command === "string" || !s)
    return feedback[typeof command === "string" ? command : "invalid_input"];
  const { summary, characters, choices } = data;
  const alias = s.alias && short(s.alias);
  switch (kind) {
    case "active-character":
      return short(characters.find((c) => c.id === data.activeCharacterId)?.name ?? "–");
    case "character-switch":
      return `Wechsel\n${alias || short(characters.find((c) => c.id === s.target)?.name ?? "–")}`;
    case "open-cases":
      return `${summary.openCases ?? "–"}\nAkten`;
    case "task-counter":
      return `${summary.openTasks ?? "–"}\nAufgaben`;
    case "next-deadline":
      return summary.nextDeadline ? remaining(summary.nextDeadline.dueAt, now) : "Keine\nFrist";
    case "timeline-marker":
      return `+ Marker\n${alias || short(s.label ?? "")}`;
    case "case-shortcut":
      return alias || "Akte";
    case "template-copy":
      return alias || "Vorlage";
    case "quick-note":
      return "Notiz";
    case "lease-summary":
      return choices?.lease
        ? `${choices.lease.amount.toLocaleString("de-DE")} $\n${choices.lease.due.slice(5).split("-").reverse().join(".")}.`
        : "Rate\n–";
    case "inventory-count":
      return `${alias || "Lager"}\n${choices?.inventory.find((i) => i.id === s.entityId)?.quantity ?? "–"} Stk.`;
    case "minigolf":
      return choices?.hole === 0 ? "Runde\nfertig" : `Bahn\n${choices?.hole ?? "–"}`;
    default:
      return alias || short(s.moduleId ?? "–");
  }
}
export class DutyTimer {
  private start?: number;
  private elapsed = 0;
  toggle(now: number) {
    if (this.start === undefined) this.start = now;
    else {
      this.elapsed += now - this.start;
      this.start = undefined;
    }
  }
  display(now: number) {
    const sec = Math.max(
      0,
      Math.floor((this.elapsed + (this.start === undefined ? 0 : now - this.start)) / 1000),
    );
    const digits = [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].map((n) =>
      String(n).padStart(2, "0"),
    );
    return `${this.start === undefined ? "Pause" : "Dienst"}\n${digits.join(":")}`;
  }
}
