// Shared by the lobby and expedition renderers. Town appearances only select
// a visual here. The expedition gets its own authenticated artifact ID.
import { syncGuildOutfit } from "./standalone-guild-wearables.js";

const PENDANT = 0, PROFILE = 1, CLASP = 2;
const CELL = 128, ROW = 2;
const WHITE = 0xffffff;

// Two samples per character pixel keep the cut of the stone legible at town zoom.
function paintNecklace(c, view) {
  const colors = view === PENDANT ? {
    k:"#552b37", b:"#985139", g:"#dd9853", y:"#ffdf8d", l:"#fff9d4",
    d:"#61082c", r:"#a50932", s:"#d70835", v:"#ff2441", p:"#ff8491", w:"#fffdf5",
  } : {
    k:"#713441", b:"#ad5d34", g:"#ec9c3b", y:"#ffdc79", l:"#fff6c6",
    d:"#770f30", r:"#af002c", s:"#dc052c", v:"#ff1c3d", p:"#ff6270", w:"#fff7ec",
  };
  function stamp(x, y, rows) {
    rows.forEach((row, j) => {
      for (let i = 0; i < row.length; i++) {
        if (row[i] === " ") continue;
        c.fillStyle = colors[row[i]];
        c.fillRect(x + i, y + j, 1, 1);
      }
    });
  }
  c.translate(32,32);
  if (view === CLASP) {
    stamp(-11,-3,[
      "bk                  kb",
      " ygbb            bbgy ",
      "  kyylgggbyybggglyyk  ",
      "     bbbbgyygbbbb     ",
      "         kggk         ",
    ]);
    return;
  }
  // Draw the diffused light first so it cannot wash out the ruby facets.
  c.save();
  if (view === PROFILE) c.scale(.52,.61);
  else c.scale(1,.78);
  const glow = c.createRadialGradient(0,0,0,0,0,32);
  for (const [r,color] of [[0,"#fff2ac"],[.23,"#ffe2eed9"],[.43,"#ff89ac99"],[.68,"#ff587b42"],[1,"#ff286000"]]) {
    glow.addColorStop(r,color);
  }
  c.fillStyle = glow;
  c.fillRect(-32,-32,64,64);
  c.restore();
  if (view === PROFILE) {
    stamp(-3,-12,[
      "                gb", "             bgyyk", "          bgyylgb",
      "       bgyylgb", "     gyyygb", "   gylgb", "  yygb",
      " gyb", "byvg", "gwvgb", "gvsrb", "gsrdb", "brdg",
      " byb", "  gb", "  yb", "  g", "  b",
    ]);
    return;
  }
  // Fine chain and paired gold leaves. Keep open space around the drop.
  for (const sign of [1,-1]) {
    c.save();
    c.scale(sign,1);
    stamp(0,-12,[
      "          yb", "          lg", "         yb", "        lg",
      "       yb", "      lg", "     yg  yb", "    glgygb",
      "    gbyg", "    lg bb", "     yg", "     bb",
    ]);
    c.restore();
  }
  stamp(-5,-5,[
    "   lyyy   ",
    "  grssrg  ",
    " yppwvsrb ",
    " lwppvsrb ",
    "ypvvsrrrdg",
    " yvsrrdsg ",
    " grrrsvrb ",
    "  brsrrb  ",
    "   bygb   ",
    "    gb    ",
    "    yb    ",
    "   glyg   ",
    "    gb    ",
    "    b     ",
  ]);
}

// Draw the little sprites once. Animation only changes the quad transforms,
// opacity and tint, even in a crowd of players with the same artifact.
function makeAtlas({ Texture }) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = CELL * ROW;
  const c = canvas.getContext("2d");
  function tile(id, draw) {
    c.save();
    c.translate(id % ROW * CELL, Math.floor(id / ROW) * CELL);
    c.scale(CELL / 64, CELL / 64);
    c.beginPath();
    c.rect(0, 0, 64, 64);
    c.clip();
    c.fillStyle = c.strokeStyle = "#fff";
    c.lineJoin = "round";
    draw();
    c.restore();
  }
  for (const view of [PENDANT, PROFILE, CLASP]) tile(view, () => paintNecklace(c,view));
  const texture = new Texture(canvas);
  return { texture, destroy() { texture.dispose(); } };
}

// Batch all necklaces in the same camera plane as player sprites.
function makeBatch(world, resources) {
  const { Geometry, Attribute, Material, Mesh, DoubleSide } = resources;
  const atlas = makeAtlas(resources);
  const { camRight, camUp, camBack } = world.shared;
  const material = new Material({
    uniforms: { camRight, camUp, camBack, atlas: { value: atlas.texture } },
    side: DoubleSide, transparent: true, depthWrite: false,
    vertexShader: `
      uniform vec3 camRight, camUp, camBack;
      attribute vec3 offset;
      attribute vec4 tint;
      varying vec4 vTint;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vTint = tint;
        vec3 p = position + camRight * offset.x + camUp * offset.y + camBack * offset.z;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D atlas;
      varying vec4 vTint;
      varying vec2 vUv;
      void main() {
        gl_FragColor = texture2D(atlas, vUv) * vTint;
      }`,
  });
  let count = 0, capacity = 64;
  function allocate(previous) {
    const geometry = new Geometry(), indices = [];
    for (let i = 0; i < capacity * 4; i += 4) indices.push(i,i+1,i+2,i,i+2,i+3);
    geometry.setIndex(indices);
    for (const [name,size] of [["position",3],["offset",3],["uv",2],["tint",4]]) {
      const attr = new Attribute(new Float32Array(capacity * 4 * size), size);
      if (previous) attr.array.set(previous.attributes[name].array);
      geometry.setAttribute(name,attr);
    }
    previous?.dispose();
    return geometry;
  }
  const mesh = new Mesh(allocate(),material);
  mesh.name = "guild-artifact-fx";
  mesh.frustumCulled = false;
  mesh.renderOrder = 2.45;
  world.scene.add(mesh);
  let x, y, z;
  function center(player) {
    x = player.x;
    z = player.y;
    y = world.heightAt(x,z) + (player.view.groundLift ?? 0);
  }
  function draw(tile, dx, dy, width, height, color, alpha, depth) {
    if (alpha <= .005) return;
    if (count === capacity) {
      capacity *= 2;
      mesh.geometry = allocate(mesh.geometry);
    }
    const { position, offset, uv, tint } = mesh.geometry.attributes;
    for (let corner = 0; corner < 4; corner++) {
      const i = count * 4 + corner;
      const right = +(corner === 1 || corner === 2), top = +(corner >= 2);
      const u = (right - .5) * width, v = (top - .5) * height;
      position.setXYZ(i,x,y,z);
      offset.setXYZ(i,dx+u,dy+v,depth);
      uv.setXY(i,(tile % ROW + right) / ROW,1 - (Math.floor(tile / ROW) + 1 - top) / ROW);
      tint.setXYZW(i,(color >> 16)/255,((color >> 8)&255)/255,(color&255)/255,alpha);
    }
    count++;
  }
  function flush() {
    mesh.visible = count > 0;
    mesh.geometry.setDrawRange(0,count * 6);
    if (!count) return;
    for (const attr of Object.values(mesh.geometry.attributes)) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,count * 4 * attr.itemSize);
      attr.needsUpdate = true;
    }
    count = 0;
  }
  function destroy() {
    world.scene.remove(mesh);
    mesh.geometry.dispose();
    material.dispose();
    atlas.destroy();
  }
  return { center, draw, flush, destroy };
}

// Use the neck socket of the displayed body frame. The head can turn on its
// own while idle, so following the hair texture would move the necklace too.
export function drawGuildNecklace(sprite, draw, alpha) {
  const body = sprite.sprites.get("body");
  if (!sprite.visible || !body?.visible || sprite.actionName === "dead") return;
  const sheet = sprite.sheets.body;
  const { dirs } = sheet.action(sprite.actionName);
  const frames = dirs[sprite.dir % dirs.length];
  const frame = frames.find(([id]) => sheet.textures[id] === body.texture);
  if (!frame) return;
  // The combat animations reuse the same diagonal view for two directions.
  const dir = dirs[0][0][0] === dirs[1][0][0] ? (sprite.dir | 1) : sprite.dir;
  const [,neckX,neckY] = frame;
  const side = dir > 4 ? 1 : -1;
  const rear = dir >= 3 && dir <= 5;
  const profile = dir === 2 || dir === 6;
  // Same 0.6 spacing as World3D.emit. Sit between clothing and hair/gear,
  // including when a shield, cart or falcon occupies a layer behind the body.
  let depth = 28.3;
  for (const layer of sprite.children) {
    if (layer === body) break;
    if (layer.visible && layer.alpha > 0) depth += .6;
  }
  if (rear) {
    // Rear-facing RO frames anchor at the upper corner of the head.
    draw(CLASP, neckX + (dir === 5 ? 12 : -12), -neckY - 20, 32, 32, WHITE, alpha, depth);
  } else if (profile) {
    draw(PROFILE, neckX + side * 3, -neckY - 6, -side * 32, 32, WHITE, alpha, depth);
  } else {
    draw(PENDANT, neckX - .5, -neckY - 6, dir === 0 ? 32 : 25, 32, WHITE, alpha, depth);
  }
}

export function renderGuildArtifacts(scene, resources, ownItem, others) {
  function render(player,item) {
    const sprite = player?.sprite;
    if (!sprite || (!item && !sprite.guildOutfit)) return;
    const parts = scene.guildFxResources ??= resources();
    syncGuildOutfit(sprite,item,parts.hammer,parts.helmet);
    if (item !== 2630 || player.dead || !player.view.visible || !player.view.alpha) return;
    if (!scene.guildFx) {
      scene.guildFx = makeBatch(scene.world3d,parts);
      scene.cleanup.push(scene.guildFx.destroy);
    }
    scene.guildFx.center(player);
    drawGuildNecklace(sprite,scene.guildFx.draw,player.view.alpha);
  }
  if (others) for (const peer of others.values()) {
    // Battle rosters carry verified costumes outside the player-supplied look.
    if (peer.avatar) render(peer.avatar.player,peer.artifact);
    else render(peer.player,peer.look?.artifact);
  }
  render(scene.player,ownItem);
  scene.guildFx?.flush();
}
