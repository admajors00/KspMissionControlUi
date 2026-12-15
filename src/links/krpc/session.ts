/**
 * The kRPC client library behind a small port. KrpcLink depends on KrpcSession (an interface), so tests can
 * drive it with a fake, and the library can change without touching the link (dependency inversion).
 */
import { type Connection, type KRPC, type SpaceCenter, connect, getObjectId } from "@krpc-org/krpc";

export interface StreamHandle {
  remove(): Promise<void>;
  setRate(hz: number): Promise<void>;
}

export interface KrpcSession {
  readonly spaceCenter: SpaceCenter.Service;
  readonly krpc: KRPC.Service;
  /**
   * Stream one remote call. `call` must make exactly one call on already-resolved objects, for example
   * `() => flight.getMeanAltitude()`. `onEnd` runs if the server ends the stream or the connection drops.
   */
  stream<T>(call: () => Promise<T>, onValue: (value: T) => void, onEnd: (error: Error) => void, hz: number): Promise<StreamHandle>;
  /** Stable id of a remote object, as a string. */
  idOf(obj: object): string;
  /** Resolves when the connection closes for any reason. */
  readonly closed: Promise<Error>;
  close(): Promise<void>;
}

export interface KrpcEndpoint {
  address: string;
  port: number;
  clientName?: string;
  /** Full WebSocket URL to use instead of ws://address:port/ (the game gateway, e.g. wss://host/__game/krpc/). */
  url?: string;
}

/**
 * The library always opens ws://address:port/. To reach kRPC at another URL (wss through the game gateway), swap the
 * global WebSocket for this one call: connect() runs synchronously up to `new WebSocket(...)` before its first await,
 * so the swap covers exactly that socket. session.test.ts checks that this stays true.
 */
export function connectAt(url: string, name: string): Promise<Connection> {
  const Native = globalThis.WebSocket;
  globalThis.WebSocket = class extends Native {
    constructor(_url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
    }
  } as typeof WebSocket;
  try {
    return connect({ name });
  } finally {
    globalThis.WebSocket = Native;
  }
}

/** Connect with the official @krpc-org/krpc client (Protobuf over WebSockets). */
export async function openKrpcSession(ep: KrpcEndpoint): Promise<KrpcSession> {
  const name = ep.clientName ?? "Mission Control";
  const conn: Connection = await (ep.url ? connectAt(ep.url, name) : connect({ address: ep.address, port: ep.port, name }));
  let markClosed: (e: Error) => void = () => {};
  const closed = new Promise<Error>((res) => (markClosed = res));
  // The library reports a dropped connection by ending every stream; watch one cheap stream as a heartbeat.
  const heartbeat = await conn.addStream(() => conn.spaceCenter.getUT());
  await heartbeat.setRate(1);
  heartbeat.addEndCallback((e) => markClosed(e));

  return {
    spaceCenter: conn.spaceCenter,
    krpc: conn.krpc,
    async stream<T>(call: () => Promise<T>, onValue: (v: T) => void, onEnd: (e: Error) => void, hz: number) {
      const s = await conn.addStream(call);
      if (hz > 0) await s.setRate(hz);
      s.addCallback(onValue as (v: unknown) => void);
      s.addEndCallback(onEnd);
      // Deliver the first value even if it arrived before the callback was attached.
      s.get().then(onValue as (v: unknown) => void, () => {});
      return {
        remove: () => s.remove(),
        setRate: (r: number) => s.setRate(r),
      };
    },
    idOf: (obj) => getObjectId(obj as never).toString(),
    closed,
    async close() {
      await conn.close();
      markClosed(new Error("closed"));
    },
  };
}
