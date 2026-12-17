import { randomUUID } from "node:crypto";
import { type Ack, type Command, type Failure, type Outgoing, type Snapshot, wire } from "./protocol.js";

export type Status =
  | "loading"
  | "setup"
  | "offline"
  | "stale"
  | "live"
  | "uncertain"
  | "revoked"
  | "conflict"
  | "save_failed"
  | "incompatible";
export type Result = Failure | "timeout" | "ok" | "unresolved";
type Flight = { id: string; until: number; resolve: (result: Result) => void };

export class SnapshotStore {
  status: Status = "loading";
  snapshot?: Snapshot;
  private pending?: Flight;
  private received = 0;
  private opened = 0;
  private pingAt = 0;
  private connected = false;
  private minRevision = 0;
  constructor(
    private send: (value: Outgoing) => boolean,
    private now = Date.now,
  ) {}

  ready() {
    this.connected = true;
    this.opened = this.now();
    this.status = "loading";
    this.pingAt = 0;
    this.tick();
  }
  disconnected(setup = false) {
    this.connected = false;
    this.finish("not_connected");
    this.snapshot = undefined;
    this.status = setup ? "setup" : "offline";
  }
  receive(message: unknown) {
    if (!this.connected || !wire.fromPage(message)) return;
    if ("signal" in message) {
      this.status = message.signal;
      this.snapshot = undefined;
      this.finish(message.signal === "save_failed" ? "save_failed" : "not_connected");
    } else if ("protocol" in message) {
      const current = this.snapshot;
      if (
        current?.instanceId === message.instanceId &&
        message.revision < Math.max(current.revision, this.minRevision)
      )
        return;
      if (current && current.instanceId !== message.instanceId) this.finish("conflict");
      this.snapshot = message;
      this.received = this.now();
      this.minRevision = message.revision;
      this.status = "live";
    } else this.ack(message);
  }
  private ack(ack: Ack) {
    if (!this.pending || this.pending.id !== ack.requestId) return;
    if (ack.revision > this.minRevision || !ack.ok) {
      this.status = "loading";
      this.minRevision = ack.revision;
      this.pingAt = 0;
    }
    this.finish(ack.ok ? (ack.unresolved ? "unresolved" : "ok") : (ack.error ?? "invalid_input"));
  }
  private finish(result: Result) {
    this.pending?.resolve(result);
    this.pending = undefined;
  }
  get active() {
    return this.status === "live" && this.now() - this.received < 15000 ? this.snapshot : undefined;
  }
  tick() {
    const time = this.now();
    if (!this.connected) return;
    if (this.pending && time >= this.pending.until) {
      this.finish("timeout");
      this.status = "uncertain";
      this.pingAt = 0;
    }
    if (!this.snapshot && this.status === "loading" && time - this.opened >= 15000) this.status = "offline";
    if (this.snapshot && time - this.received >= 15000) {
      this.status = "stale";
      if (time - this.received >= 30000) {
        this.snapshot = undefined;
        this.status = "offline";
      }
    }
    if (time >= this.pingAt) {
      this.pingAt = time + 5000;
      if (!this.send({ signal: "ping" })) this.disconnected();
    }
  }
  async execute(command: Command): Promise<Result> {
    const s = this.active;
    if (!s) return "not_connected";
    if (!s.activeCharacterId) return "character_changed";
    if (this.pending) return "conflict";
    const request = {
      ...command,
      protocol: 1 as const,
      instanceId: s.instanceId,
      expectedRevision: s.revision,
      characterId: s.activeCharacterId,
      requestId: randomUUID(),
    };
    if (!wire.request(request)) return "invalid_input";
    return new Promise((resolve) => {
      this.pending = { id: request.requestId, until: this.now() + 5000, resolve };
      if (!this.send(request)) this.disconnected();
    });
  }
}
