/**
 * Composition root: the only place that knows the concrete link classes. Everything else receives the
 * abstractions (TelemetrySource, CommandSink, CraftDirectory, LinkStatus).
 */
import { gatewayUrl, usesGateway } from "./gateway";
import { KrpcLink } from "./krpc/KrpcLink";
import type { SelectionStore } from "./krpc/CraftTracker";
import { openKrpcSession } from "./krpc/session";
import { LinkRouter } from "./LinkRouter";
import { TelemachusLink } from "./telemachus/TelemachusLink";

export interface KrpcSettings {
  enabled: boolean;
  /** Host name or IP of the kRPC server; blank = same host as Telemachus. */
  address: string;
  /** Port of kRPC's "Protobuf over WebSockets" server (50001 by default). */
  port: number;
}

const LS_KRPC = "mc.krpc";
const LS_CRAFT = "mc.krpc.craft";

export const DEFAULT_KRPC: KrpcSettings = { enabled: false, address: "", port: 50001 };

export function loadKrpcSettings(): KrpcSettings {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KRPC) ?? "null");
    if (v && typeof v === "object") {
      return { enabled: !!v.enabled, address: typeof v.address === "string" ? v.address : "", port: Number(v.port) || DEFAULT_KRPC.port };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULT_KRPC };
}

export function saveKrpcSettings(s: KrpcSettings) {
  try {
    localStorage.setItem(LS_KRPC, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

/** Host name of a "host:port" string, for defaulting the kRPC address to the Telemachus machine. */
export function hostOf(hostPort: string): string {
  const hp = hostPort.trim().replace(/^\w+:\/\//, "").replace(/\/.*$/, "");
  if (hp.startsWith("[")) return hp.slice(1, hp.indexOf("]"));
  return hp.split(":")[0] || "localhost";
}

/** This browser's craft choice, remembered across reloads. */
export const localSelectionStore: SelectionStore = {
  load() {
    try {
      const v = JSON.parse(localStorage.getItem(LS_CRAFT) ?? "null");
      return v && typeof v.id === "string" ? { id: v.id, name: String(v.name ?? v.id) } : null;
    } catch {
      return null;
    }
  },
  save(sel) {
    try {
      if (sel) localStorage.setItem(LS_CRAFT, JSON.stringify(sel));
      else localStorage.removeItem(LS_CRAFT);
    } catch {
      /* ignore */
    }
  },
};

export interface Hub {
  telemachus: TelemachusLink;
  krpc: KrpcLink | null;
  router: LinkRouter;
  connect(): void;
  disconnect(): void;
  setRate(ms: number): void;
}

export function createHub(hostPort: string, rate: number, krpc: KrpcSettings): Hub {
  const telemachus = new TelemachusLink(hostPort, rate);
  const address = krpc.address.trim() || hostOf(hostPort);
  // The host that served an HTTPS page (a tunnel) is reached through its game gateway, not on its kRPC port.
  const url = usesGateway(address) ? `${gatewayUrl("krpc", "wss")}/` : undefined;
  const k = krpc.enabled
    ? new KrpcLink({ open: () => openKrpcSession({ address, port: krpc.port, url }), selection: localSelectionStore })
    : null;
  k?.setRate(rate);
  const router = new LinkRouter(telemachus, k);
  return {
    telemachus,
    krpc: k,
    router,
    connect() {
      telemachus.connect();
      k?.connect();
    },
    disconnect() {
      router.dispose();
      telemachus.disconnect();
      k?.disconnect();
    },
    setRate(ms) {
      telemachus.setRate(ms);
      k?.setRate(ms);
    },
  };
}
