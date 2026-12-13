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
}

/** Connect with the official @krpc-org/krpc client (Protobuf over WebSockets). */
export async function openKrpcSession(ep: KrpcEndpoint): Promise<KrpcSession> {
  const conn: Connection = await connect({ address: ep.address, port: ep.port, name: ep.clientName ?? "Mission Control" });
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
