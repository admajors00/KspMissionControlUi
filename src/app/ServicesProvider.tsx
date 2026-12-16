import { type ReactNode, createContext, useContext } from "react";
import type { Services } from "./services";

const ServicesContext = createContext<Services | null>(null);

export function ServicesProvider(props: { services: Services; children: ReactNode }) {
  return <ServicesContext.Provider value={props.services}>{props.children}</ServicesContext.Provider>;
}

export function useServices(): Services {
  const s = useContext(ServicesContext);
  if (!s) throw new Error("No ServicesProvider above this component");
  return s;
}

/** A feature's own service (see defineService). */
export function useService<T>(get: (s: Services) => T): T {
  return get(useServices());
}
