/**
 * Number lists packed into base64 text, for saving big grids in localStorage: about a quarter of their JSON size.
 * Little-endian, whatever the machine.
 */

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(text: string): Uint8Array | null {
  try {
    const s = atob(text);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** Whole numbers from -32768 to 32767; others are rounded and clamped. */
export function packInt16(values: readonly number[]): string {
  const view = new DataView(new ArrayBuffer(values.length * 2));
  values.forEach((v, i) => view.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(v))), true));
  return toBase64(new Uint8Array(view.buffer));
}
/** The numbers packInt16 packed, or null when the text isn't `count` of them. */
export function unpackInt16(text: string, count: number): number[] | null {
  const bytes = fromBase64(text);
  if (!bytes || bytes.length !== count * 2) return null;
  const view = new DataView(bytes.buffer);
  return Array.from({ length: count }, (_, i) => view.getInt16(i * 2, true));
}

/** Whole numbers from 0 to 255. */
export function packUint8(values: readonly number[]): string {
  return toBase64(Uint8Array.from(values, (v) => Math.max(0, Math.min(255, Math.round(v)))));
}
export function unpackUint8(text: string, count: number): number[] | null {
  const bytes = fromBase64(text);
  return bytes && bytes.length === count ? Array.from(bytes) : null;
}
