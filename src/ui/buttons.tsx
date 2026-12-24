import { useEffect, useRef, useState } from "react";

/** The push button and the guarded switch. */

// ---------- Push button with indicator pip ----------

export function PushButton(props: {
  label: string;
  onPress: () => Promise<unknown> | void;
  lit?: boolean;
  tone?: "green" | "amber" | "red";
  face?: "amber" | "red";
  disabled?: boolean;
  title?: string;
}) {
  const [busy, setBusy] = useState(false);
  const press = async () => {
    setBusy(true);
    try {
      await props.onPress();
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      className={`pb ${props.lit ? "lit" : ""} ${props.tone ?? ""} ${props.face ? props.face + "-face" : ""} ${busy ? "pending" : ""}`}
      onClick={press}
      disabled={props.disabled}
      aria-pressed={props.lit}
      title={props.title}
    >
      <span className="pip" />
      {props.label}
    </button>
  );
}

// ---------- Guarded switch (two-step: lift cover, flip toggle) ----------

export function GuardedSwitch(props: {
  label: string;
  onFire: () => Promise<unknown> | void;
  disabled?: boolean;
  /** Require a second confirm flip within this window (ms) after arming. */
  armMs?: number;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const [fired, setFired] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    if (!open) setArmed(false);
    if (!open) return;
    // the cover drops back after 6 s if nothing happens
    const t = setTimeout(() => setOpen(false), 6000);
    return () => clearTimeout(t);
  }, [open, armed]);

  const flip = async () => {
    if (props.disabled || !open) return;
    if (props.armMs && !armed) {
      setArmed(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setArmed(false), props.armMs);
      return;
    }
    setArmed(false);
    setFired(true);
    try {
      await props.onFire();
    } finally {
      setTimeout(() => {
        setFired(false);
        setOpen(false);
      }, 600);
    }
  };

  return (
    <div className="guarded" title={props.title}>
      <div className="gs-label">{props.label}</div>
      <div className="gs-housing">
        <div className="gs-base">
          <button
            className={`gs-toggle ${fired ? "up" : ""}`}
            onClick={flip}
            disabled={props.disabled || !open}
            tabIndex={open ? 0 : -1}
            aria-label={`${props.label} switch${props.armMs ? (armed ? " — armed, flip again to fire" : " — flip to arm") : ""}`}
          />
        </div>
        <button
          className={`gs-cover ${open ? "open" : ""}`}
          onClick={() => !props.disabled && setOpen((o) => !o)}
          aria-label={`${props.label} guard ${open ? "close" : "open"}`}
          aria-expanded={open}
          disabled={props.disabled}
        >
          {!open && "GUARD"}
        </button>
      </div>
      <div className={`gs-state ${armed ? "armed" : ""}`} aria-live="polite">
        {props.disabled ? "INHIBIT" : fired ? "FIRE" : armed ? "ARMED" : open ? "SAFE—OPEN" : "SAFE"}
      </div>
    </div>
  );
}
