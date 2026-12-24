// Skill durations are in seconds. Apply the defender's total VIT once at
// impact and use a single millisecond deadline for movement and attacks.
export function stunMs(seconds,vit){
  return Math.round(seconds*10*(100-Math.min(100,Math.max(0,vit))));
}
