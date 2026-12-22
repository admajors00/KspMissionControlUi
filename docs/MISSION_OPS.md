# Mission operations

Roles, Go/No-Go polls, switchboards and SimSup failures, for a team flying one mission. The design record is [MISSION_OPS_PLAN.md](MISSION_OPS_PLAN.md).

For a mission flown by a team, each person at their own browser on their own console. Everything here needs kRPC (LINK → ENABLE KRPC) and the dev or preview server (`npm run dev` / `npm run preview`), which hosts the shared **ops hub** on `/__ops`. The packaged, Telemachus-served build runs without it, solo.

**Join.** A browser that has never joined is asked to pick a name and a console when it opens the app. To change later, click **JOIN MISSION** in the top bar and pick a name and a console. Roles decide who works each switchboard (EECOM power, BOOSTER propellant, INCO comms, EECOM/SURGEON life support) and who answers polls. With nobody on a console, anyone may work its board. With nobody on FLIGHT, anyone may lead. These are the default roles: names and permissions are editable from the game PC (see *Roles and permissions* under [Customizing the layout](USER_GUIDE.md#customizing-the-layout)). A role without the COMMAND permission (OBSERVER, SIMSUP) can't send commands to the craft.

**MISSION station.** Shows:
- the crew roster and mission clock (FLIGHT starts it);
- the **Go/No-Go** board: FLIGHT calls a poll, every console answers GO / NO-GO / STANDBY, and a banner nags the consoles that haven't;
- **flight rules**, written by FLIGHT;
- **anomaly reports**;
- the shared **mission log**, which exports to CSV.

**Switchboards** (EECOM, BOOSTER, INCO, SURGEON) list the followed craft's parts with the switches KSP really has:
- **flow on/off** (isolates a bank or tank);
- **crossfeed** and **transfers** between parts;
- solar panels, fuel cells, reaction wheels, lights, radiators, engines (on/off, gimbal lock, thrust limit), antennas and Kerbalism processes.

Each board also shows craft totals and their **rate** (units/s over the last 12 s, isolated parts included). These are tools, not repair buttons: faults are diagnosed and worked around. On **HARD** difficulty, part levels are hidden and only craft totals show, so a fault must be found by isolation tests.

**SIMSUP** (the hidden simulation supervisor) arms failures on any craft:
- **When:** now, at a mission time (the craft's MET), at a random time in a window, or on an event (reaching orbit, the first burn after orbit, altitude above/below, entering an SOI, landing).
- **Which:** a chosen scenario and part, or "random" (a scenario and part that fit the craft).

The team never sees a fault. They see symptoms, report them, and act. SimSup sees each fault's timeline: started, first report, first action, isolated, cleared. **PUBLISH DEBRIEF** reveals it to everyone in the mission log. The **brownout cascade** option shuts a craft's reaction wheels down below 10 % charge, until it's back over 25 %.

| Scenario | What happens | Needs |
|---|---|---|
| Battery short | The bank bleeds charge while it's on the bus; isolating it stops the bleed (isolated 30 s = fixed) | An FTE-1 drain valve on the bank that can drain ElectricCharge |
| Dead battery bank | The bank's flow is cut and stays cut | — |
| Solar panel jammed | A deployable panel retracts and stays retracted | A deployable panel |
| Fuel cell failure | A resource converter stops and won't restart | A fuel cell / converter |
| Propellant leak | A tank drains overboard until it's empty; save what you can by transferring it out | An FTE-1 drain valve on the tank |
| Engine gimbal stuck | The gimbal locks | A gimballed engine |
| Engine failure | The engine shuts down and won't relight | An engine |
| Reaction wheel failure | The wheel stops and won't restart | A reaction wheel |
| Antenna failure | A deployable antenna retracts and won't extend | A deployable antenna |
| Radiator jammed | A deployable radiator retracts | A deployable radiator |
| Life-support process failure | A Kerbalism process (scrubber, recycler) stops and won't restart | Kerbalism |

"Broken part" faults are held: the engine re-applies them every second, so switching the part back doesn't work until SimSup clears the fault ("repaired"). Each scenario is one small object in `server/fault/scenarios/`; adding one is one more `register(...)` line in `server/fault/registry.ts`.

**Setting up a craft for faults (in the VAB/SPH):**
- **Tag** batteries, tanks and other parts (right-click → name tag) so everyone can call them by name: `battery-A`, `tank-3`, `dish`. Name tags come from the **KSPCommunityPartModules** or **kOS** mod (either one, from CKAN). Without them everything still works: identical parts are numbered instead (`Z-200 Battery Bank #1`, `#2`, in the craft's part order).
- To make a bank or tank able to **short or leak**, fit it with an **FTE-1 Drain Valve**. The valve drains the part it's attached to; the fault engine opens and closes it. KSP decides which resources a valve can drain; if it can't drain ElectricCharge, SimSup won't offer a short on that bank.

**Starting the fault engine.** On the SIMSUP console, enter the kRPC address as the **dev server** sees it (`localhost` when KSP runs on the same PC) and press CONNECT. It opens its own kRPC connection ("Mission Control Fault Engine"), so leave kRPC's auto-accept on or accept it in KSP.

**Kerbalism.** SURGEON (and the life switchboard) read Kerbalism's resources: Food, Water, Oxygen, CO₂, Nitrogen and wastes. They show how long each lasts at the current rate, and the process switches (Kerbalism `ProcessController` modules). Radiation and stress live inside Kerbalism and aren't available through kRPC.

**Not yet checked in KSP** (built and tested against the mock; check them in a real flight):
- whether the FTE-1 drain valve can drain ElectricCharge;
- the field names Kerbalism's process controller uses (`running`, `title`);
- the crossfeed toggle's button names ("Enable/Disable Crossfeed");
- kRPC's resource transfers between specific parts.

