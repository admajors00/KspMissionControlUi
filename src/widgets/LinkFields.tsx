import type { ReactNode } from "react";

export interface LinkValue {
  enabled: boolean;
  /** Blank = the Telemachus host. */
  host: string;
  /** As typed. */
  port: string;
}

/** An optional link's checkbox, host and port, with help underneath: the body of a LINK dialog section. */
export function LinkFields(props: {
  value: LinkValue;
  onChange: (v: LinkValue) => void;
  gameHost: string;
  title: string;
  hostLabel: string;
  portLabel: string;
  defaultPort: number;
  children: ReactNode;
}) {
  const { value, onChange } = props;
  return (
    <>
      <label className="field check-row">
        <input type="checkbox" checked={value.enabled} onChange={(e) => onChange({ ...value, enabled: e.target.checked })} />
        {props.title}
      </label>
      {value.enabled && (
        <>
          <div className="row">
            <label className="field" style={{ flex: 3 }}>
              {props.hostLabel}
              <input value={value.host} onChange={(e) => onChange({ ...value, host: e.target.value })} placeholder={`${props.gameHost} (same as Telemachus)`} />
            </label>
            <label className="field" style={{ flex: 1 }}>
              {props.portLabel}
              <input value={value.port} inputMode="numeric" onChange={(e) => onChange({ ...value, port: e.target.value.replace(/\D/g, "") })} placeholder={String(props.defaultPort)} />
            </label>
          </div>
          {props.children}
        </>
      )}
    </>
  );
}

/** The link's `auto` flag after the dialog: a checkbox the operator changed is a choice; one left alone keeps following the game. */
export const stillAuto = (saved: { auto?: boolean; enabled: boolean }, v: LinkValue): boolean => !!saved.auto && v.enabled === saved.enabled;
