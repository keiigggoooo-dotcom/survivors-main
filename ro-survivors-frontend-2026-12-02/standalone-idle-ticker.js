// The title and roster screens cover the whole game canvas. Stop its ticker
// there and look again every 100 ms until something needs it.
export function createIdlePause(ticker, busy, wait = 100) {
  const stop = ticker.stop;
  let timer = 0;
  // A stop from anywhere else must stay stopped, so it also cancels the wake.
  ticker.stop = function () {
    clearTimeout(timer);
    return stop.call(this);
  };
  const wake = () => {
    if (busy()) ticker.start();
    else timer = setTimeout(wake, wait);
  };
  // Call first in the ticker callback; true means this tick has nothing to do.
  return () => {
    if (busy()) return false;
    ticker.stop();
    timer = setTimeout(wake, wait);
    return true;
  };
}
