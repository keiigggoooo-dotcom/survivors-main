import { readFileSync } from "node:fs";

const read = name => JSON.parse(readFileSync(new URL(`../../ro-survivors-frontend-2026-12-02/${name}`, import.meta.url)));

export const releaseTranslations = read("release-translations.json");

// The shipped release.json with each version's translations attached.
export function translatedRelease() {
  const attach = entry => ({ ...entry, ...(releaseTranslations[entry.version] && { translations: releaseTranslations[entry.version] }) });
  const release = read("release.json");
  return { ...attach(release), history: release.history.map(attach) };
}
