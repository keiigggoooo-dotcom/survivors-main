// Register reviewed, same-site MODs here. See docs/extensions.md.
import { p2p } from "./p2p/index.js";
import { costumes } from "./costumes/index.js";
import { guide } from "./guide/index.js";
import { pkArena } from "./pk-arena/index.js";

// Fullarea v1. Each value is the fraction of the cast radius hit per tick.
const fullarea = {
  id: "fullarea", apiVersion: 1,
  groundCoverage: {
    storm_gust: 1, lord_of_vermilion: 1, meteor_storm: 1, heavens_drive: 1,
    thunderstorm: 1, arrow_rain: 1, flaming_petals: 1, ore_discovery: 1,
  },
};

const mods = [p2p, fullarea, costumes, guide, pkArena];
const query = new URLSearchParams(globalThis.location?.search);
const disabled = new Set(query.getAll("nomod"));
if (query.has("nop2p")) disabled.add("p2p");
export const localExtensions = mods.filter(mod => !disabled.has(mod.id));
