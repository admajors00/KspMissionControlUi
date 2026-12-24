import { type ComponentProps, type ReactNode } from "react";

/** Panel frames and the modal dialog. */

/** A panel's riveted frame, without its title plate (the layout grid draws its own, with edit tools). */
export function PanelFrame({ hazard, className = "", children, ...section }: { hazard?: boolean } & ComponentProps<"section">) {
  return (
    <section className={`panel ${hazard ? "hazard-edge" : ""} ${className}`} {...section}>
      <span className="rivet tl" />
      <span className="rivet tr" />
      <span className="rivet bl" />
      <span className="rivet br" />
      {children}
    </section>
  );
}

/** A framed, titled panel: dialogs and the kit. Panels on a tab get their frame from the layout instead. */
export function Panel(props: { title: string; className?: string; hazard?: boolean; children: ReactNode }) {
  return (
    <PanelFrame hazard={props.hazard} className={props.className} aria-label={props.title}>
      <h2 className="plate">{props.title}</h2>
      <div className="panel-body">{props.children}</div>
    </PanelFrame>
  );
}

/** A panel in front of everything else. Esc closes it; so does clicking outside it, with `dismissable`. */
export function Modal(props: { title: string; label?: string; wide?: boolean; dismissable?: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-label={props.label ?? props.title} onKeyDown={(e) => e.key === "Escape" && props.onClose()} onClick={props.dismissable ? props.onClose : undefined}>
      <div className={`modal ${props.wide ? "wide" : ""}`} onClick={(e) => e.stopPropagation()}>
        <Panel title={props.title} hazard>
          {props.children}
        </Panel>
      </div>
    </div>
  );
}
