// What an administrator can change in the PK arena while it is running. A change is
// written down before it applies, and the last one is in force again after a restart.
// The starting values are the guild war's own.
import { defaults as WAR, limits as WAR_LIMITS, openCommands } from "./guild-war-settings.mjs";

const COMBAT = ["pvp", "pvpBurst", "pvpRefill", "respawn", "respawnStep", "respawnMax"];
export const pkDefaults = Object.freeze({ ...Object.fromEntries(COMBAT.map(key => [key, WAR[key]])),
  perAddress: 8,                        // players from one network at the same time
  openFrom: 1230, openUntil: 1380 });   // the public rooms: 20:30 to 23:00 in Taiwan, see pkHours()
export const pkLimits = Object.freeze({ ...Object.fromEntries(COMBAT.map(key => [key, WAR_LIMITS[key]])),
  pvp: [1, 100], perAddress: [1, 320], openFrom: [0, 1439], openUntil: [0, 1439] });
const KEYS = Object.keys(pkDefaults);
export const validPkRules = rules => !!rules && typeof rules === "object" && Object.keys(rules).length === KEYS.length &&
  KEYS.every(key => Number.isInteger(rules[key]) && rules[key] >= pkLimits[key][0] && rules[key] <= pkLimits[key][1]) && rules.respawn <= rules.respawnMax;
// Entries from before a rule existed: it had its starting value.
const complete = rules => ({ ...pkDefaults, ...rules });

// file: where to keep the changes, or null to keep them until the service stops.
export function createPkSettings({ file = null, now = Date.now, log = () => {} } = {}) {
  let rules = pkDefaults, version = 0, journal = null, failed = false;
  if (file) try {
    journal = openCommands(file);
    const [last] = journal.recent();
    if (last) {
      version = Number(last.id);
      if (validPkRules(complete(last.rules))) rules = Object.freeze(complete(last.rules));
      else log("PK arena settings are not valid, using the starting values");
    }
  } catch (error) { failed = true; log(`PK arena settings unavailable: ${error.message}`); }
  return {
    get rules() { return rules; },
    respawnMs: defeats => 1000 * Math.min(rules.respawnMax, rules.respawn + rules.respawnStep * Math.max(0, defeats - 1)),
    // request: {mode: "read"} or {mode: "now", version, rules}. version is the one the
    // administrator was looking at, so two of them cannot overwrite each other. An admin
    // page from before a rule existed does not send it, and it stays what it is.
    manage(actor, request = {}) {
      if (!actor) return { error: "denied" };
      if (failed) return { error: "unavailable" };
      try {
        if (request.mode !== "read") {
          const wanted = request.rules && typeof request.rules === "object" ? { ...rules, ...request.rules } : null;
          if (request.mode !== "now" || !validPkRules(wanted)) return { error: "invalid" };
          if (request.version !== version) return { error: "changed" };
          if (KEYS.some(key => wanted[key] !== rules[key])) {
            const next = Object.freeze(Object.fromEntries(KEYS.map(key => [key, wanted[key]])));
            version = Number((journal ??= openCommands(null)).record(actor, now(), { mode: "now", rules: next }, rules).id);
            rules = next;
          }
        }
        return { version, now: now(), rules, defaults: pkDefaults, limits: pkLimits,
          history: (journal?.recent() ?? []).map(({ id, actor, at, rules, prior }) => ({ id: Number(id), actor, at, rules: complete(rules), prior: complete(prior) })) };
      } catch (error) { log(`PK arena settings save failed: ${error.message}`); return { error: "unavailable" }; }
    },
    close() { journal?.close(); journal = null; },
  };
}
