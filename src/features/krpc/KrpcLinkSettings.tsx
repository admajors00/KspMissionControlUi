import { defineLinkSettings } from "../../app/feature";
import { useSession } from "../../app/hooks";
import { KRPC } from "../../core/links/ids";
import { DEFAULT_KRPC } from "../../core/links/krpc/settings";
import { LinkFields, type LinkValue, stillAuto } from "../../widgets/LinkFields";

function KrpcForm(props: { value: LinkValue; onChange: (v: LinkValue) => void; gameHost: string }) {
  const link = useSession((s) => s.links[KRPC]);
  return (
    <LinkFields {...props} title="KRPC — SEE AND FLY ANY CRAFT IN PHYSICS RANGE" hostLabel="KRPC HOST" portLabel="WEBSOCKETS PORT" defaultPort={DEFAULT_KRPC.port}>
      <p className="dim" style={{ margin: 0, fontSize: 12, lineHeight: 1.4 }}>
        NEEDS KRPC 0.8+ WITH ITS "PROTOBUF OVER WEBSOCKETS" SERVER RUNNING (PORT 50001 BY DEFAULT). FROM ANOTHER PC: SET THE SERVER'S ADDRESS TO
        "ANY" AND ADD THIS PAGE'S ORIGIN ({typeof location !== "undefined" ? location.origin.toUpperCase() : ""}) TO ITS ORIGINS. TELEMACHUS STILL
        PROVIDES CAMERAS AND THE VALUES KRPC DOESN'T.
      </p>
      {link && link.state !== "open" && link.error && <div className="screen amber">KRPC: {link.error.toUpperCase()}</div>}
    </LinkFields>
  );
}

export const krpcLinkSettings = defineLinkSettings<LinkValue>({
  id: KRPC,
  load({ krpcSettings }) {
    const { enabled, address, port } = krpcSettings.get();
    return { enabled, host: address, port: String(port) };
  },
  save({ krpcSettings }, v) {
    krpcSettings.set({ enabled: v.enabled, address: v.host.trim(), port: Number(v.port) || DEFAULT_KRPC.port, auto: stillAuto(krpcSettings.get(), v) });
  },
  Form: KrpcForm,
});
