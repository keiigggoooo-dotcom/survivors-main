// Injected into a hunt's browser. Count the entire victory sequence, including
// a badge that may have faded before the results screen opens.
export function observeMvpCues(world, audio) {
  const counts = { badges: 0, sounds: 0 };
  const layer = world.numberLayer, add = layer.addChild.bind(layer), play = audio.play.bind(audio);
  layer.addChild = (...views) => {
    if (views.some(view => view.label === "MVP")) counts.badges++;
    return add(...views);
  };
  audio.play = (id, ...args) => {
    if (id === "mvp") counts.sounds++;
    return play(id, ...args);
  };
  return counts;
}
