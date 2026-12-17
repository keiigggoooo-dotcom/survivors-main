// iOS answers a focused input near the bottom by panning the whole page up:
// the game view slides off the top, a black gap opens under it and the chat
// toggle ends up below the input. The game page never scrolls, so while the
// chat input has focus (and just after the keyboard closes) put the page back
// at its origin. The native chat's --kb (keyboard height from visualViewport)
// then lifts the chat above the keyboard instead.
const TEXT_FIELD = "input:not([type=button]):not([type=checkbox]):not([type=radio]),textarea,select,[contenteditable=true]";
const MAX_RESETS = 6;

export function keepChatAboveKeyboard({ root, input, viewport = globalThis.visualViewport ?? null }) {
  let frame = 0, closing = 0, resets = 0;
  const panned = () => window.scrollX || window.scrollY || viewport?.offsetTop || viewport?.offsetLeft;
  function reset() {
    frame = 0;
    const active = document.activeElement;
    if (active !== input && active?.matches?.(TEXT_FIELD)) return;
    // Cap the resets per focus so a browser that insists on panning cannot loop.
    if (resets >= MAX_RESETS) return;
    let moved = false;
    for (let node = root.parentElement; node; node = node.parentElement) {
      if (node.scrollTop || node.scrollLeft) { node.scrollTop = 0; node.scrollLeft = 0; moved = true; }
    }
    if (panned()) { window.scrollTo(0, 0); moved = true; }
    if (moved) resets++;
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(reset); };
  const follow = () => { if (document.activeElement === input || closing) schedule(); };
  const focus = () => { resets = 0; clearTimeout(closing); closing = 0; schedule(); };
  const blur = () => {
    resets = 0; clearTimeout(closing);
    closing = setTimeout(() => { closing = 0; reset(); }, 600);
    schedule();
  };
  input.addEventListener("focus", focus);
  input.addEventListener("blur", blur);
  viewport?.addEventListener("resize", follow);
  viewport?.addEventListener("scroll", follow);
  window.addEventListener("scroll", follow);
  return () => {
    input.removeEventListener("focus", focus);
    input.removeEventListener("blur", blur);
    viewport?.removeEventListener("resize", follow);
    viewport?.removeEventListener("scroll", follow);
    window.removeEventListener("scroll", follow);
    cancelAnimationFrame(frame);
    clearTimeout(closing);
  };
}
