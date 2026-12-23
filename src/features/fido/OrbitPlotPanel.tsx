import { OrbitPlot } from "../../ui/instruments";
import { useOrbit } from "../../app/useOrbit";

export function OrbitPlotPanel() {
  const { sma, ecc, argPe, ta, body, b } = useOrbit();
  return (
    <div className="screen">
      <OrbitPlot sma={sma} ecc={ecc} argPe={argPe} trueAnomaly={ta} bodyRadius={b?.radius} atmosphere={b?.atmo} bodyName={body} />
    </div>
  );
}
