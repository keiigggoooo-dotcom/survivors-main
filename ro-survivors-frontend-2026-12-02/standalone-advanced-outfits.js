import { glastAdvancement } from "./standalone-glast-heim-story.js";

export function advancedOutfit(job, gender) {
  if (typeof job !== "string" || (gender !== "m" && gender !== "f")) return undefined;
  const body = job.endsWith("_peco") ? job.slice(0, -5) : job;
  const next = glastAdvancement({ job: body, look: { gender } });
  // Awakened classes keep their own outfit.
  return next?.awakening ? undefined : next?.id;
}

export function advancedAppearance(job, gender, bodies) {
  const id = advancedOutfit(job, gender);
  if (!id) return {};
  const bodyJob = job.endsWith("_peco") ? `${id}_peco` : id;
  return bodies[bodyJob]?.[gender]?.json ? { bodyJob } : {};
}
