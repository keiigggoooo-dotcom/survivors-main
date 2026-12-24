// Per-sprite shader inputs, packed into one GPU buffer.
//
// The sprite batches used to keep one buffer per input (centre, rectangle, uv, tint, bias) and send
// every buffer whole on every frame, unused room included. A crowded battle made about 120 uploads a
// frame. Here all inputs of one sprite sit side by side, so a batch makes one upload, and only for
// the sprites it draws.
//
// three.js draws interleaved buffers, but its own classes for them are not in the bundle. These have
// the fields its renderer reads.

const DYNAMIC_DRAW = 35048;

class InstanceAttribute {
  constructor(data, itemSize, offset) {
    this.isInterleavedBufferAttribute = true;
    this.data = data;
    this.itemSize = itemSize;
    this.offset = offset;
    this.normalized = false;
  }

  get count() { return this.data.count; }
  get array() { return this.data.array; }
}

export class InstanceBuffer {
  // layout: [name, floats per sprite] in the order the values are written.
  constructor(layout, capacity, previous = null) {
    this.isInstancedInterleavedBuffer = true;
    this.meshPerAttribute = 1;
    this.usage = DYNAMIC_DRAW;
    this.version = 0;
    this.updateRanges = [];
    this.layout = layout;
    this.stride = layout.reduce((sum, [, size]) => sum + size, 0);
    this.count = capacity;
    this.array = new Float32Array(capacity * this.stride);
    if (previous) this.array.set(previous.array);
  }

  attach(geometry) {
    let offset = 0;
    for (const [name, size] of this.layout) {
      geometry.setAttribute(name, new InstanceAttribute(this, size, offset));
      offset += size;
    }
  }

  // Send the first `used` sprites with the next draw.
  commit(used) {
    if (used <= 0) return;
    // A batch that was not drawn keeps its old range, so replace it instead of adding one.
    this.updateRanges.length = 0;
    this.updateRanges.push({ start: 0, count: used * this.stride });
    this.version++;
  }

  clearUpdateRanges() { this.updateRanges.length = 0; }
  onUploadCallback() {}
}

export const SPRITE_LAYOUT = [["iCenter", 3], ["iRect", 4], ["iUv", 4], ["iColor", 4], ["iBias", 1]];
export const DECAL_LAYOUT = [["iCenter", 3], ["iSize", 2], ["iColor", 4]];
