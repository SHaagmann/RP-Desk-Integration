import { type ChildProcessByStdio, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import type { Outgoing } from "./protocol.js";
import { SnapshotStore } from "./snapshot-store.js";

export function frame(value: unknown) {
  const body = Buffer.from(JSON.stringify(value));
  if (body.length > 65536) throw RangeError();
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length);
  return Buffer.concat([header, body]);
}
export class Decoder {
  private buffer: Buffer = Buffer.alloc(0);
  push(chunk: Buffer, receive: (v: unknown) => void) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (this.buffer.length >= 4) {
      const size = this.buffer.readUInt32LE();
      if (!size || size > 65536) throw RangeError();
      if (this.buffer.length < size + 4) return;
      const body = this.buffer.subarray(4, size + 4);
      this.buffer = this.buffer.subarray(size + 4);
      receive(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)));
    }
  }
}

export class PipeClient {
  readonly store = new SnapshotStore((value) => this.send(value));
  private child?: ChildProcessByStdio<Writable, Readable, null>;
  private abort = new AbortController();
  private next = 0;
  private delay = 1000;
  private send(value: Outgoing) {
    const pipe = this.child?.stdin;
    if (!pipe?.writable || pipe.writableNeedDrain) {
      this.child?.kill();
      return false;
    }
    pipe.write(frame(value));
    return true;
  }
  tick() {
    this.store.tick();
    if (this.abort.signal.aborted || this.child || Date.now() < this.next) return;
    const root = process.env.LOCALAPPDATA;
    const exe = root && join(root, "RPDesk", "RPDeskHost.exe");
    if (!exe || !existsSync(exe)) {
      this.store.disconnected(true);
      this.next = Date.now() + 5000;
      return;
    }
    const child = spawn(exe, ["--plugin"], {
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
      signal: this.abort.signal,
    });
    this.child = child;
    this.store.disconnected();
    const decoder = new Decoder();
    child.on("error", () => child.kill());
    child.stdin.on("error", () => child.kill());
    child.stdout.on("data", (data: Buffer) => {
      try {
        decoder.push(data, (value) => {
          if (value && typeof value === "object" && "signal" in value && value.signal === "ready") {
            this.delay = 1000;
            this.store.ready();
          } else this.store.receive(value);
        });
      } catch {
        child.kill();
      }
    });
    child.on("close", (code) => {
      this.child = undefined;
      this.next = Date.now() + this.delay;
      this.delay = Math.min(10000, this.delay * 2);
      this.store.disconnected(code !== 0);
    });
  }
  close() {
    this.abort.abort();
    this.store.disconnected();
  }
}
