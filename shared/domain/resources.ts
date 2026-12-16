/** Resource names as KSP and Kerbalism spell them, grouped by who cares about them. */

export const ELECTRIC_CHARGE = "ElectricCharge";

/** Propellants that live in tanks with a flow switch. */
export const PROPELLANTS = ["LiquidFuel", "Oxidizer", "MonoPropellant", "XenonGas"];

/** What the CONSUMABLES gauges list, in order. */
export const CONSUMABLES = ["LiquidFuel", "Oxidizer", "MonoPropellant", ELECTRIC_CHARGE, "SolidFuel", "XenonGas", "Ablator"];

/** Kerbalism supplies the crew uses up... */
export const CREW_SUPPLIES = ["Oxygen", "Food", "Water", "Nitrogen"];
/** ...and wastes that fill their tanks. */
export const CREW_WASTES = ["CarbonDioxide", "WasteWater", "Waste"];

/** Everything on the life-support switchboard. */
export const LIFE_SUPPORT = ["Food", "Water", "Oxygen", "CarbonDioxide", "Nitrogen", "WasteWater", "Waste", "Ammonia", "Hydrogen", "Shielding"];

const SHORT: Record<string, string> = { ElectricCharge: "EC", LiquidFuel: "LF", Oxidizer: "OX", MonoPropellant: "MONO", CarbonDioxide: "CO₂", XenonGas: "XE" };

/** Short name for tight spaces: "LF", "CO₂"; others as they are. */
export const shortResource = (name: string): string => SHORT[name] ?? name;
