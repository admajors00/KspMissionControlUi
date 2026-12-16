import { hostOf } from "../host";
import { gatewayUrl, usesGateway } from "../gateway";

export interface KrpcSettings {
  enabled: boolean;
  /** Host name or IP of the kRPC server; blank = same host as Telemachus. */
  address: string;
  /** Port of kRPC's "Protobuf over WebSockets" server (50001 by default). */
  port: number;
  /** Never set in the LINK dialog: `enabled` follows whether kRPC answers (see links/autoLinks.ts). */
  auto?: boolean;
}

export const DEFAULT_KRPC: KrpcSettings = { enabled: false, address: "", port: 50001, auto: true };

export function sanitizeKrpcSettings(raw: unknown): KrpcSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_KRPC };
  const v = raw as Partial<KrpcSettings>;
  return {
    enabled: !!v.enabled,
    address: typeof v.address === "string" ? v.address : "",
    port: Number(v.port) || DEFAULT_KRPC.port,
    auto: v.auto !== false, // saved before the auto setting existed: never chosen in the dialog
  };
}

/**
 * Where kRPC is: the address (blank = the Telemachus host) and port, and for the host that served an HTTPS page (a
 * tunnel) the game gateway's URL instead of the port.
 */
export function krpcEndpoint(hostPort: string, krpc: KrpcSettings): { address: string; port: number; url: string; gateway: boolean } {
  const address = krpc.address.trim() || hostOf(hostPort);
  if (usesGateway(address)) return { address, port: krpc.port, url: `${gatewayUrl("krpc", "wss")}/`, gateway: true };
  return { address, port: krpc.port, url: `ws://${address.includes(":") ? `[${address}]` : address}:${krpc.port}/`, gateway: false };
}
