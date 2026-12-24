// Steps from one cell (the player) to the rest of a walk grid, for monsters
// that need a way around walls. Moves go to the 8 neighbours, never across the
// corner of a wall; a stairway link also costs one step.
//
// The player enters a new cell several times a second and most monsters are near
// them, so the search stops at the farthest cell somebody asked about and goes on
// from there when needed. A breadth-first search labels cells in order of
// distance: once a cell has its label, every nearer cell has its final one too.
export const FLOW_UNREACHED = 65535;
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export class FlowField {
  constructor(w, h, mask) {
    this.w = w;
    this.h = h;
    this.mask = mask;
    // Labels so far. Read them through at() or complete(), except right after
    // at(cell), when all cells nearer than that one are known to be final.
    this.steps = new Uint16Array(w * h).fill(FLOW_UNREACHED);
    this.offsets = STEPS.map(([x, y]) => y * w + x);
    this.exits = null;
    this.queue = null;
    this.head = this.tail = 0;
    this.links = null;
  }

  // One bit per direction that leaves the cell. Walls never change in a battle.
  prepare() {
    const { w, h, mask } = this, exits = this.exits = new Uint8Array(w * h);
    this.queue = new Int32Array(w * h);
    for (let y = 0, cell = 0; y < h; y++) for (let x = 0; x < w; x++, cell++) {
      const right = x + 1 < w && mask[cell + 1], left = x > 0 && mask[cell - 1];
      const down = y + 1 < h && mask[cell + w], up = y > 0 && mask[cell - w];
      exits[cell] = (right ? 1 : 0) | (left ? 2 : 0) | (down ? 4 : 0) | (up ? 8 : 0)
        | (right && down && mask[cell + w + 1] ? 16 : 0) | (right && up && mask[cell - w + 1] ? 32 : 0)
        | (left && down && mask[cell + w - 1] ? 64 : 0) | (left && up && mask[cell - w - 1] ? 128 : 0);
    }
  }

  // links: Map of cell -> cells one step away through a stairway.
  start(source, links) {
    if (!this.exits) this.prepare();
    this.steps.fill(FLOW_UNREACHED);
    this.links = links.size ? links : null;
    this.steps[source] = 0;
    this.queue[0] = source;
    this.head = 0;
    this.tail = 1;
  }

  at(cell) {
    if (this.steps[cell] === FLOW_UNREACHED && this.head < this.tail) this.search(cell);
    return this.steps[cell];
  }

  // Every cell labelled. Also needed before the links change.
  complete() {
    if (this.head < this.tail) this.search(-1);
    return this.steps;
  }

  // Drop an unfinished search: the caller fills in the labels itself.
  abandon() {
    this.head = this.tail = 0;
    return this.steps;
  }

  search(goal) {
    const { steps, queue, exits, offsets, links } = this;
    let { head, tail } = this;
    while (head < tail && (goal < 0 || steps[goal] === FLOW_UNREACHED)) {
      const cell = queue[head++], next = steps[cell] + 1;
      for (let bits = exits[cell], k = 0; bits; bits >>= 1, k++) {
        if (!(bits & 1)) continue;
        const target = cell + offsets[k];
        if (steps[target] <= next) continue;
        steps[target] = next;
        queue[tail++] = target;
      }
      const stairs = links?.get(cell);
      if (stairs) for (const target of stairs) {
        if (steps[target] <= next) continue;
        steps[target] = next;
        queue[tail++] = target;
      }
    }
    this.head = head;
    this.tail = tail;
  }
}
