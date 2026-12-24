import { useCallback, useEffect, useRef, useState } from "react";
import type { TabDef } from "../../shared/config/model";
import { canSeeTab } from "../../shared/ops/roles";
import { useLayout, useMyRole, useOps, useRoles, useServices, useSession, useTabs } from "../app/hooks";
import { startApp } from "../app/wiring";
import { KRPC } from "../core/links/ids";
import { FEATURES } from "../features/index";
import { EditBar } from "../layout/editor/EditBar";
import { EditorDialogs } from "../layout/editor/index";
import { TabView } from "../layout/TabView";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import { CRTOverlay } from "../ui/instruments";
import { ConnectDialog } from "./ConnectDialog";
import { CraftPicker } from "./CraftPicker";
import { JoinDialog } from "./JoinDialog";
import { Kit } from "./Kit";
import { PollBanner } from "./PollBanner";
import { useControlKeys, useEditKeys, useTabKeys } from "./shortcuts";
import { StatusBar } from "./StatusBar";
import { TabBar } from "./TabBar";
import { TopBar } from "./TopBar";

/** Tabs this browser shows: all of them while editing, else those open to everyone, to this role, or all (allTabs). */
function useVisibleTabs(): TabDef[] {
  const tabs = useTabs();
  const role = useMyRole();
  const roles = useRoles();
  const editing = useLayout((s) => s.editing);
  if (editing) return tabs;
  return tabs.filter((t) => canSeeTab(roles, role, t.roles));
}

function useHash(): [string, (h: string) => void] {
  const get = () => location.hash.replace(/^#\/?/, "");
  const [h, setH] = useState(get);
  useEffect(() => {
    const on = () => setH(get());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return [h, (x) => (location.hash = `/${x}`)];
}

/** A yes/no choice of this browser's, on unless it was switched off. */
function useSavedSwitch(key: string): [boolean, (on: boolean) => void] {
  const { storage } = useServices();
  const [on, setOn] = useState(() => storage.get(key) !== "0");
  useEffect(() => storage.set(key, on ? "1" : "0"), [storage, key, on]);
  return [on, setOn];
}

/** A new browser (never joined) is asked for its console once the hub answers. Asked once per page load. */
function useAskForRole(ask: () => void) {
  const needsRole = useOps((s) => s.connected && !s.identity);
  const asked = useRef(false);
  useEffect(() => {
    if (!needsRole || asked.current) return;
    asked.current = true;
    ask();
  }, [needsRole, ask]);
}

type Dialog = "link" | "craft" | "join" | null;

export function App() {
  const services = useServices();
  useEffect(() => startApp(services, FEATURES), [services]);
  useControlKeys();
  useEditKeys();

  const [tabId, setTab] = useHash();
  const [crt, setCrt] = useSavedSwitch("mc.crt");
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);
  useAskForRole(useCallback(() => setDialog("join"), []));

  const tabs = useVisibleTabs();
  const active = tabs.find((t) => t.id === tabId) ?? tabs[0];
  useTabKeys((i) => tabs[i] && setTab(tabs[i].id));
  const editing = useLayout((s) => s.editing);
  const canChooseCraft = useSession((s) => !!s.links[KRPC]);
  return (
    <div className="shell">
      <ErrorBoundary what="TOP BAR">
        <TopBar onConn={() => setDialog("link")} onCraft={() => setDialog(canChooseCraft ? "craft" : "link")} onRole={() => setDialog("join")} crt={crt} setCrt={setCrt} />
        <PollBanner />
      </ErrorBoundary>
      <ErrorBoundary what="TAB BAR">
        <TabBar tabs={tabs} active={active?.id} onPick={setTab} editing={editing} />
      </ErrorBoundary>
      <main className="station" role="tabpanel" onClick={editing ? () => services.layout.clearSelected() : undefined}>
        <ErrorBoundary what="TAB" resetKey={active?.id}>
          {tabId === "kit" ? <Kit /> : active ? <TabView key={active.id} tab={active} editBar={<EditBar tab={active} />} /> : <div className="screen amber">NO TABS FOR THIS ROLE. OPEN LAYOUT TO ADD ONE.</div>}
        </ErrorBoundary>
      </main>
      <ErrorBoundary what="STATUS BAR">
        <StatusBar />
      </ErrorBoundary>
      <ErrorBoundary what="DIALOG" resetKey={dialog ?? ""} onClose={close}>
        {dialog === "link" && <ConnectDialog onClose={close} />}
        {dialog === "join" && <JoinDialog onClose={close} />}
        {dialog === "craft" && <CraftPicker onClose={close} />}
      </ErrorBoundary>
      <ErrorBoundary what="LAYOUT EDITOR">
        <EditorDialogs />
      </ErrorBoundary>
      <CRTOverlay enabled={crt} />
    </div>
  );
}
