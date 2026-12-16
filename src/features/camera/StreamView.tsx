import { useEffect, useRef, useState } from "react";
import type { FeedCamera } from "../../core/cameras/types";
import { Reticle } from "./Reticle";

/** JRTI MJPEG: the browser plays it; we only notice the first frame and losses (then retry). */
export function StreamView(props: { cam: FeedCamera; size: "full" | "preview"; index: number; count: number }) {
  const { cam, size } = props;
  const url = (size === "preview" ? cam.previewUrl : cam.streamUrl) ?? cam.streamUrl ?? cam.snapshotUrl();
  const [state, setState] = useState<"acquiring" | "live" | "los">("acquiring");
  const [attempt, setAttempt] = useState(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    setState("acquiring");
    setAttempt(0);
  }, [url]);
  useEffect(
    () => () => {
      if (retry.current) clearTimeout(retry.current);
    },
    [],
  );
  const src = `${url}${url.includes("?") ? "&" : "?"}mc=${attempt}`;
  return (
    <div className="camera wide">
      <img
        key={src}
        className="hq"
        src={src}
        alt={`Camera ${cam.name}`}
        onLoad={() => setState("live")}
        onError={() => {
          // Camera closed, craft unloaded or JRTI restarting: show LOS and try again in a moment.
          setState("los");
          if (retry.current) clearTimeout(retry.current);
          retry.current = setTimeout(() => setAttempt((a) => a + 1), 2500);
        }}
        style={{ visibility: state === "live" ? "visible" : "hidden" }}
      />
      {state !== "live" && <div className="no-signal">{state === "acquiring" ? "ACQUIRING…" : "NO VIDEO"}</div>}
      <Reticle />
      <div className="cam-osd" aria-live="polite">
        {props.index >= 0 ? `CAM ${props.index + 1}/${props.count} · ` : ""}
        {cam.name.toUpperCase()} · {state === "live" ? `LIVE${size === "preview" ? " · PREVIEW" : ""}` : state === "acquiring" ? "ACQ" : "LOS"}
      </div>
    </div>
  );
}
