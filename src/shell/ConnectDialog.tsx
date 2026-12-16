import { useState } from "react";
import { useServices } from "../app/hooks";
import { hostOf } from "../core/links/host";
import { FEATURES } from "../features/index";
import { Modal, PushButton } from "../ui/components";

const SECTIONS = FEATURES.flatMap((f) => f.linkSettings ?? []);

/** Where the game is: Telemachus, then a section for each optional link the features bring. */
export function ConnectDialog({ onClose }: { onClose: () => void }) {
  const services = useServices();
  const { session } = services;
  const [host, setHost] = useState(() => session.store.getState().hostPort);
  const [values, setValues] = useState(() => SECTIONS.map((x) => x.load(services)));
  const acquire = () => {
    session.setHost(host);
    SECTIONS.forEach((x, i) => x.save(services, values[i]));
    session.connect();
    onClose();
  };
  return (
    <Modal title="GROUND STATION LINK" label="Ground station link" onClose={onClose}>
      <form
        className="panel-body"
        onSubmit={(e) => {
          e.preventDefault();
          acquire();
        }}
      >
        <label className="field">
          TELEMACHUS — KSP HOST : PORT
          <input autoFocus value={host} onChange={(e) => setHost(e.target.value)} placeholder="localhost:8085" />
        </label>
        <p className="dim" style={{ margin: 0, fontSize: 12, lineHeight: 1.4 }}>
          CONNECTS TO ws://HOST:PORT/datalink. FOR A REMOTE PC, SET IPADDRESS IN TELEMACHUS config.xml (DEFAULT 0.0.0.0) AND OPEN PORT 8085.
          A VESSEL MUST CARRY A TELEMACHUS ANTENNA THAT IS POWERED AND ACTIVE.
        </p>
        {SECTIONS.map((x, i) => (
          <x.Form key={x.id} value={values[i]} onChange={(v) => setValues((all) => all.map((old, j) => (j === i ? v : old)))} gameHost={hostOf(host)} />
        ))}
        <div className="row">
          <PushButton label="CANCEL" onPress={onClose} />
          <button className="pb amber-face" type="submit">
            <span className="pip" />
            ACQUIRE
          </button>
        </div>
      </form>
    </Modal>
  );
}
