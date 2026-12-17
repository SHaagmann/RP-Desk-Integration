import "../../extension/protocol.js";

export type Snapshot = {
  protocol: 1;
  instanceId: string;
  revision: number;
  observedAt: string;
  characters: { id: string; name: string }[];
  activeCharacterId: string | null;
  visibleModules: string[];
  summary: {
    openCases: number | null;
    openTasks: number | null;
    nextDeadline: { id: string; dueAt: string; label?: string } | null;
  };
  choices?: {
    cases: string[];
    snippets: string[];
    inventory: { id: string; quantity: number }[];
    lease: { due: string; amount: number } | null;
    hole: number | null;
  };
};
export type Command =
  | { command: "navigate"; payload: { moduleId: string } }
  | { command: "switchCharacter"; payload: { targetCharacterId: string } }
  | { command: "openCase"; payload: { entityId: string } }
  | { command: "addTimelineEvent"; payload: { label: string } }
  | { command: "openQuickNote"; payload: Record<string, never> }
  | { command: "getTemplate"; payload: { templateId: string } };
export type Request = Command & {
  protocol: 1;
  requestId: string;
  instanceId: string;
  expectedRevision: number;
  characterId: string | null;
};
export type Failure =
  "not_connected" | "character_changed" | "hidden_module" | "conflict" | "invalid_input" | "save_failed";
export type Ack = { requestId: string; revision: number; ok: boolean; error?: Failure; unresolved?: true };
export type Reply = Snapshot | Ack | { signal: "revoked" | "conflict" | "save_failed" | "incompatible" };
export type Outgoing = Request | { signal: "ping" };

interface Contract {
  sites: string[];
  modules: string[];
  siteOf(value: unknown): string | undefined;
  id(value: unknown): value is string;
  label(value: unknown): value is string;
  request(value: unknown): value is Request;
  snapshot(value: unknown): value is Snapshot;
  ack(value: unknown): value is Ack;
  fromPage(value: unknown): value is Reply;
}
export const wire = (globalThis as typeof globalThis & { RPDeskWire: Contract }).RPDeskWire;
