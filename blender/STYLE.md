# Model style rules

Set by George's review of the outdoor unit (2026-12-01). Every component follows these.

- **Real proportions** from typical products in the 14–16 kW class. No brand marks or logos anywhere.
- **Cabinets:** material `casing` (light warm grey, slight clear coat), bevel 8–14 mm with 3–4 segments, a top cover lip, a dark base or plinth, and visible panel seams.
- **Detail level:** the outdoor unit is the bar. Every unit shows its functional details: grilles, louvres, a rating plate, a status LED, service fittings. Fine repeated detail (fins, louvres) is welcome but must stay inside the size budget.
- **Metals:** brass for hydraulic fittings, valves and unions; copper for refrigerant lines and coils; dark steel for guards and mounts.
- **Dark recesses** (fan chambers, openings) are near-black, so moving parts read clearly.
- **Moving and live parts** are separate named nodes: `fan*`, `impeller`, `led_*`, `display`, `water`.
- **Pipe connections** are empties named `port_*`, with their local +Z pointing along the pipe (+Y after glTF export).
- **Cut-away tanks:** the front 120° of the shell is removed (`shell_cut` glass covers it), showing the jacket, the yellow PU foam at the cut faces, the steel inner wall, the water and any coil.
