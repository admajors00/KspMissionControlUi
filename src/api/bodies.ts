/**
 * Stock KSP bodies: radius and atmosphere height (m) for the orbit plot, and sidereal rotation period (s) for
 * the navball's surface-velocity markers.
 */
export const BODIES: Record<string, { radius: number; atmo?: number; rotation: number }> = {
  Kerbol: { radius: 261600000, atmo: 600000, rotation: 432000 },
  Moho: { radius: 250000, rotation: 1210000 },
  Eve: { radius: 700000, atmo: 90000, rotation: 80500 },
  Gilly: { radius: 13000, rotation: 28255 },
  Kerbin: { radius: 600000, atmo: 70000, rotation: 21549.425 },
  Mun: { radius: 200000, rotation: 138984.38 },
  Minmus: { radius: 60000, rotation: 40400 },
  Duna: { radius: 320000, atmo: 50000, rotation: 65517.859 },
  Ike: { radius: 130000, rotation: 65517.862 },
  Dres: { radius: 138000, rotation: 34800 },
  Jool: { radius: 6000000, atmo: 200000, rotation: 36000 },
  Laythe: { radius: 500000, atmo: 50000, rotation: 52980.879 },
  Vall: { radius: 300000, rotation: 105962.09 },
  Tylo: { radius: 600000, rotation: 211926.36 },
  Bop: { radius: 65000, rotation: 544507.43 },
  Pol: { radius: 44000, rotation: 901902.62 },
  Eeloo: { radius: 210000, rotation: 19460 },
};
