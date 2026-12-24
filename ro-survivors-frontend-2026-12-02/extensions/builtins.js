import { shellLabels } from "../standalone-ui-text.js";
import { PYRAMID_MONSTERS, PYRAMID_NAMES_ZH, PYRAMID_NAMES_JA, PYRAMID_GEAR_SOURCES } from "../standalone-pyramid.js";
import { ORC_VILLAGE_MONSTERS, ORC_VILLAGE_NAMES_ZH, ORC_VILLAGE_NAMES_JA, ORC_VILLAGE_GEAR_SOURCES } from "../standalone-orc-village.js";
import { LABYRINTH_MONSTERS, LABYRINTH_NAMES_ZH, LABYRINTH_NAMES_JA, LABYRINTH_GEAR_SOURCES } from "../standalone-labyrinth.js";
import {
  GEFFEN_DUNGEON_MONSTERS, GEFFEN_DUNGEON_TEXT, GEFFEN_DUNGEON_GEAR_SOURCES, GEFFEN_DUNGEON_GEAR_DROPS, GEFFEN_DUNGEON_GEAR_EXTRAS,
} from "../standalone-geffen-dungeon.js";
import { ANT_HELL_MONSTERS, ANT_HELL_TEXT } from "../standalone-ant-hell.js";
import { SOGRAT_MONSTERS, SOGRAT_TEXT } from "../standalone-phreeoni.js";
import { newYear } from "./new-year/index.js";
import { XMAS_MONSTERS, XMAS_TRANSLATIONS, XMAS_GEAR_DROPS } from "../standalone-xmas.js";

export const builtins = [
  { id: "standalone-ui", apiVersion: 1, monsters: [], translations: shellLabels },
  {
    id: "pyramid", apiVersion: 1, monsters: PYRAMID_MONSTERS,
    translations: { "zh-TW": PYRAMID_NAMES_ZH, ja: PYRAMID_NAMES_JA }, gearSources: PYRAMID_GEAR_SOURCES,
  },
  {
    id: "orc-village", apiVersion: 1, monsters: ORC_VILLAGE_MONSTERS,
    translations: { "zh-TW": ORC_VILLAGE_NAMES_ZH, ja: ORC_VILLAGE_NAMES_JA }, gearSources: ORC_VILLAGE_GEAR_SOURCES,
  },
  {
    id: "labyrinth", apiVersion: 1, monsters: LABYRINTH_MONSTERS,
    translations: { "zh-TW": LABYRINTH_NAMES_ZH, ja: LABYRINTH_NAMES_JA }, gearSources: LABYRINTH_GEAR_SOURCES,
  },
  {
    id: "geffen-dungeon", apiVersion: 1, requires: ["labyrinth"],
    monsters: GEFFEN_DUNGEON_MONSTERS, translations: GEFFEN_DUNGEON_TEXT,
    gearSources: GEFFEN_DUNGEON_GEAR_SOURCES, gearDrops: GEFFEN_DUNGEON_GEAR_DROPS,
    gearExtras: GEFFEN_DUNGEON_GEAR_EXTRAS,
  },
  { id: "ant-hell", apiVersion: 1, monsters: ANT_HELL_MONSTERS, translations: ANT_HELL_TEXT },
  { id: "sograt-desert", apiVersion: 1, monsters: SOGRAT_MONSTERS, translations: SOGRAT_TEXT },
  // Snow Festival (Lutie Field): monsters, their tier 4 (Biolab) gear drops, texts and zh-TW names.
  { id: "snow-festival", apiVersion: 1, monsters: XMAS_MONSTERS, translations: XMAS_TRANSLATIONS, gearDrops: XMAS_GEAR_DROPS },
  // New Year Festival (Amatsu Field); the rest of the festival plugs in through standalone-festivals.js.
  newYear,
];
