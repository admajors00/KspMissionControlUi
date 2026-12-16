/**
 * Composition root: the only place that knows the concrete link classes. Everything else receives the
 * abstractions (TelemetrySource, CommandSink, CraftDirectory, LinkStatus).
 */
import { gatewayUrl, usesGateway } from "./gateway";
import { KrpcLink } from "./krpc/KrpcLink";
import type { SelectionStore } from "./krpc/CraftTracker";
import { openKrpcSession } from "../../shared/krpc/session";
import { LinkRouter } from "./LinkRouter";
import { TelemachusLink } from "./telemachus/TelemachusLink";
import { TelemachusTargets } from "./telemachus/TelemachusTargets";
import type { TargetDirectory, TargetInfo } from "./types";

export interface KrpcSettings {
  enabled: boolean;
  /** Host name or IP of the kRPC server; blank = same host as Telemachus. */
  address: string;
  /** Port of kRPC's "Protobuf over WebSockets" server (50001 by default). */
  port: number;
  /** Never set in the LINK dialog: `enabled` follows whether kRPC answers (see links/autoLinks.ts). */
  auto?: boolean;
}

const LS_KRPC = "mc.krpc";
const LS_CRAFT = "mc.krpc.craft";

export const DEFAULT_KRPC: KrpcSettings = { enabled: false, address: "", port: 50001, auto: true };

export function loadKrpcSettings(): KrpcSettings {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KRPC) ?? "null");
    if (v && typeof v === "object") {
      return {
        enabled: !!v.enabled,
        address: typeof v.address === "string" ? v.address : "",
        port: Number(v.port) || DEFAULT_KRPC.port,
        auto: v.auto !== false, // saved before the auto setting existed: never chosen in the dialog
      };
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
  /** Targets: kRPC (craft and bodies) while it's connected, else Telemachus (bodies only). */
  targets: TargetDirectory;
  connect(): void;
  disconnect(): void;
  setRate(ms: number): void;
}

/**
 * Where kRPC is: the address (blank = the Telemachus host) and port, and for the host that served an HTTPS page (a
 * tunnel) the game gateway's URL instead of the port.
 */
export function krpcEndpoint(hostPort: string, krpc: KrpcSettings): { address: string; port: number; url: string } {
  const address = krpc.address.trim() || hostOf(hostPort);
  if (usesGateway(address)) return { address, port: krpc.port, url: `${gatewayUrl("krpc", "wss")}/` };
  return { address, port: krpc.port, url: `ws://${address.includes(":") ? `[${address}]` : address}:${krpc.port}/` };
}

export function createHub(hostPort: string, rate: number, krpc: KrpcSettings): Hub {
  const telemachus = new TelemachusLink(hostPort, rate);
  const ep = krpcEndpoint(hostPort, krpc);
  const address = ep.address;
  const url = usesGateway(address) ? ep.url : undefined;
  const k = krpc.enabled
    ? new KrpcLink({ open: () => openKrpcSession({ address, port: krpc.port, url }), selection: localSelectionStore })
    : null;
  k?.setRate(rate);
  const router = new LinkRouter(telemachus, k);
  const tmTargets = new TelemachusTargets(telemachus);
  const pick = (): TargetDirectory => (k && k.getState() === "open" ? k : tmTargets);
  const targets: TargetDirectory = {
    listTargets: (): Promise<TargetInfo[]> => pick().listTargets(),
    setTarget: (id) => pick().setTarget(id),
  };
  return {
    telemachus,
    krpc: k,
    router,
    targets,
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
