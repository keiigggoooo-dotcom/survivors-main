// Party battles keep running while the card, skill or deity picker is open, so
// one thumb may be holding the floating joystick while another finger taps a
// card. Browsers often drop the click for that second finger, so in a party
// battle a touch on a picker button is answered when the finger lifts over it.
// The button's own handler receives the trusted pointer event, and the click
// the browser may still send afterwards is swallowed so nothing is picked twice.
const CLICK_ECHO_MS = 800;

export function installPartyPickerTaps(doc = document) {
  const picker = doc.getElementById("picker");
  if (!picker) return () => {};
  const pressed = new Map();
  let answered = null, answeredAt = 0;
  const inPartyBattle = () => doc.body.classList.contains("in-standalone-party-battle");
  const buttonAt = (x, y) => doc.elementFromPoint(x, y)?.closest?.("button") ?? null;
  const down = event => {
    if (event.pointerType === "mouse" || !inPartyBattle()) return;
    const button = event.target?.closest?.("button");
    if (button && picker.contains(button)) pressed.set(event.pointerId, button);
  };
  const up = event => {
    const button = pressed.get(event.pointerId);
    pressed.delete(event.pointerId);
    if (!button || button.disabled || typeof button.onclick !== "function") return;
    if (buttonAt(event.clientX, event.clientY) !== button) return;
    answered = button;
    answeredAt = performance.now();
    button.onclick(event);
  };
  const cancel = event => pressed.delete(event.pointerId);
  const echo = event => {
    if (!answered || performance.now() - answeredAt > CLICK_ECHO_MS) return;
    if (event.target?.closest?.("button") !== answered) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  picker.addEventListener("pointerdown", down, true);
  picker.addEventListener("pointerup", up, true);
  picker.addEventListener("pointercancel", cancel, true);
  picker.addEventListener("click", echo, true);
  return () => {
    picker.removeEventListener("pointerdown", down, true);
    picker.removeEventListener("pointerup", up, true);
    picker.removeEventListener("pointercancel", cancel, true);
    picker.removeEventListener("click", echo, true);
  };
}
