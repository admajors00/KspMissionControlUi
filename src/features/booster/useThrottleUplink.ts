import { useEffect, useRef } from "react";
import { useSend } from "../../app/hooks";
import { CMD } from "../../core/api/keys";
import { action } from "../../core/api/protocol";

/** Debounced throttle uplink (~10 Hz), always ending on the final value. */
export function useThrottleUplink() {
  const send = useSend();
  const last = useRef(0);
  const pendingV = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (v: number) => {
    const fire = (x: number) => {
      last.current = Date.now();
      pendingV.current = null;
      void send(action(CMD.setThrottle, x.toFixed(3)));
    };
    const since = Date.now() - last.current;
    if (since >= 100) fire(v);
    else {
      pendingV.current = v;
      if (!timer.current)
        timer.current = setTimeout(() => {
          timer.current = null;
          if (pendingV.current !== null) fire(pendingV.current);
        }, 100 - since);
    }
  };
}
