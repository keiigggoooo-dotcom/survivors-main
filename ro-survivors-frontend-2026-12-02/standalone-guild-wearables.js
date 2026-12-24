// A costume owns only the layers passed to the renderer. The character's real
// equipment, original animation clock, hit timing and rental stats stay intact.
const hammerJobs = new Set([
  "swordsman", "knight", "crusader", "lord_knight", "paladin",
  "acolyte", "priest", "monk", "high_priest", "champion",
  "merchant", "blacksmith", "alchemist", "whitesmith", "creator",
]);

export function canHoldGuildHammer(job) {
  return typeof job === "string" && hammerJobs.has(job.replace(/_peco$/, ""));
}

const hammers = new WeakMap(), boots = new WeakMap(), belts = new WeakMap();
function cached(cache, sheet, build) {
  if (!cache.has(sheet)) cache.set(sheet, build());
  return cache.get(sheet);
}

function surface(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d", {willReadFrequently:true});
}

function plainHammer(sheet) {
  // The weapon's cyan lightning is baked into its indexed sprites. Strip it
  // and the adjoining white sparks only from the private rental texture.
  const c = surface(sheet.canvas.width, sheet.canvas.height);
  c.drawImage(sheet.canvas,0,0);
  const image = c.getImageData(0,0,c.canvas.width,c.canvas.height);
  const data = image.data, stride = image.width * 4;
  const offsets = [-4,4,-stride,stride,-stride-4,-stride+4,stride-4,stride+4];
  const remove = [];
  for (let j = 0; j < data.length; j += 4) {
    if (!data[j+3]) continue;
    const cyan = data[j] < 180 && data[j+1] > 172 && data[j+2] > 179 && data[j+1] - data[j] > 45;
    const spark = data[j] === 237 && data[j+1] === 237 && data[j+2] === 255;
    if (cyan || spark) {
      data[j+3] = 0;
      remove.push(j);
    }
  }
  // The thin white branches can be several pixels long. Keep the white
  // reflections inside the metal, which aren't connected to a spark.
  for (const j of remove) {
    for (const offset of offsets) {
      const k = j + offset;
      if (data[k+3] && data[k] === 255 && data[k+1] === 255 && data[k+2] === 255) {
        data[k+3] = 0;
        remove.push(k);
      }
    }
  }
  c.putImageData(image,0,0);
  const frames = sheet.frames.map(({x,y,w,h,ox,oy}) => [x,y,w,h,ox,oy]);
  return new sheet.constructor(c.canvas,{frames,actions:sheet.actions});
}

function hammerPose(sprite, index, compose) {
  const {base, parts, swing} = this;
  if (sprite.sheets !== base || !parts) return;
  const {actionName,dir,headDir,cartAhead} = sprite;
  const action = actionName === "idle" ? "ready" : actionName.startsWith("attack") ? swing : actionName;
  const sequence = parts.body.action(action);
  if (action === "ready") index = Math.floor(sprite.time / sequence.delay);
  else if (action !== actionName) {
    const original = base.body.action(actionName).dirs[dir];
    index = Math.floor(index * sequence.dirs[dir].length / original.length);
  }
  const pose = compose(parts,action,dir,index,headDir,cartAhead);
  // Male monk and champion lack rear ready frames. Reuse the first visible
  // grip from their own swing, aligned with the same shoulder.
  if (action === "ready" && !pose.layers.some(layer => layer.role === "weapon")) {
    const grip = parts.weapon.actions[swing]?.dirs[dir].find(([id]) => id >= 0);
    if (grip) {
      const [,x,y] = sequence.dirs[dir][index % sequence.dirs[dir].length];
      pose.layers.push({role:"weapon",sheet:parts.weapon,frame:grip[0],x:x-grip[1],y:y-grip[2]});
    }
  }
  return pose;
}

function bodyPose(sprite,index,compose) {
  if (this.base !== sprite.sheets || !this.parts) return;
  return compose(this.parts,sprite.actionName,sprite.dir,index,sprite.headDir,sprite.cartAhead);
}

// Called for both the local actor and South Gate peers. A late weapon fetch
// may finish after a recall, a job change, or a different rental.
export function syncGuildOutfit(sprite, item, loadHammer, loadHelmet) {
  const base = sprite.sheets;
  const next = item === 2410 || item === 2629 || (item === 5022 && base.headTopId !== 5022 && loadHelmet) ||
    (item === 1530 && canHoldGuildHammer(base.bodyJob)) ? item : undefined;
  const previous = sprite.guildOutfit;
  if (previous?.item === next && (!previous || previous.base === base)) return;
  sprite.guildOutfit = undefined;
  if (previous) sprite.refresh();
  if (!next) return;
  const outfit = {base, item:next, pose:next === 1530 ? hammerPose : bodyPose};
  sprite.guildOutfit = outfit;
  if (next === 1530) {
    outfit.loading = loadGuildHammer(sprite,outfit,loadHammer);
  } else if (next === 5022) {
    outfit.loading = loadGuildHelmet(sprite,outfit,loadHelmet);
  } else {
    const body = cached(next === 2410 ? boots : belts, base.body,
      () => dressBody(base,next));
    outfit.parts = {...base,body};
    sprite.refresh();
  }
}

// Battle overlays leave the ordinary equipment and the combat kit intact.
// Town sheets can already contain the helm, and must not draw a second one.
async function loadGuildHelmet(sprite,outfit,loadHelmet) {
  const {base}=outfit;
  let helmet;
  try { helmet=await loadHelmet(base.gender); } catch { return; }
  if (!helmet || sprite.destroyed || sprite.guildOutfit!==outfit || sprite.sheets!==base) return;
  outfit.parts={...base,headgear:[base.headLow,helmet].filter(Boolean)};
  sprite.refresh();
}

async function loadGuildHammer(sprite,outfit,loadHammer) {
  const {base} = outfit;
  let sheet;
  try {
    sheet = await loadHammer(base.bodyJob,base.gender);
  } catch {
    // Leave the equipped weapon visible if the optional texture is unavailable.
    return;
  }
  if (!sheet || sprite.destroyed || sprite.guildOutfit !== outfit || sprite.sheets !== base) return;
  const weapon = cached(hammers,sheet,() => plainHammer(sheet));
  outfit.swing = weapon.actions.attack2.dirs.some(dir => dir.some(([id]) => id >= 0)) ? "attack2" : "attack3";
  outfit.parts = {...base,weapon};
  sprite.refresh();
}

// Pack the existing frames into a private sheet. Leave room outside each
// silhouette for the little feathers. Never write into a shared body palette.
function dressBody({body,bodyJob,gender},item) {
  const pad = item === 2410 ? 11 : 0;
  const width = Math.max(1024,body.canvas.width);
  let left = 0, top = 0, height = 0;
  const frames = body.frames.map(({w,h,ox,oy}) => {
    w += 2*pad;
    if (left + w > width) { left = 0; top = height; }
    const frame = [left,top,w,h,ox+pad,oy];
    left += w+1;
    height = Math.max(height,top+h+1);
    return frame;
  });
  const c = surface(width,height);
  const poses = [];
  for (const [action,{dirs}] of Object.entries(body.actions)) {
    if (action === "dead" || action.startsWith("freeze")) continue;
    const paired = dirs[0][0][0] === dirs[1][0][0];
    dirs.forEach((steps,i) => {
      for (const [frame,x,y] of steps) {
        poses[frame] ??= {action,dir:paired ? (i|1) : i,x,y};
      }
    });
  }
  const mounted = bodyJob.endsWith("_peco");
  for (const [id,f] of body.frames.entries()) {
    const [x,y,w,h,ox,oy] = frames[id];
    c.drawImage(body.canvas,f.x,f.y,f.w,f.h,x+pad,y,f.w,f.h);
    if (!poses[id]) continue;
    c.save();
    c.beginPath();
    c.rect(x,y,w,h);
    c.clip();
    c.translate(x+ox,y+oy);
    if (item === 2629) belt(c,poses[id],gender);
    else fitBoots(c,f,x+pad,y,id,poses[id],bodyJob,gender,mounted);
    c.restore();
  }
  return new body.constructor(c.canvas,{frames,actions:body.actions});
}

const colors = {
  k:"#473342", c:"#c67b39", b:"#834634", g:"#f9b64d", w:"#fffdf9", s:"#b5cee1", n:"#829bb9",
  d:"#525c7d", a:"#dfedff", v:"#315893", t:"#2d9bd0", u:"#6cf2fb", h:"#ffdda4",
  B:"#593039", D:"#874330", H:"#b36b42", G:"#edab5d", I:"#ffdb81", L:"#fff3bc",
  C:"#fff8e9", J:"#c5644a", W:"#fffef1", Y:"#fff494", O:"#ffdf72", P:"#fff5bd",
};

function stamp(c,x,y,rows,side=1) {
  rows.forEach((row,j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === " ") continue;
      c.fillStyle = colors[row[i]];
      c.fillRect(x+i*side,y+j,1,1);
    }
  });
}

const buckle = ["    BBB    ","BBBGLWIGBBB","IHHYBBBOHGI","GHJICGHDJHG"," BHGIPIGDB ","    BBB    "];
const band = ["  BBBBBBB  ","BHIHGHIGHHB","GHBHBBBHGHG"," BHHGHGHHB ","    BBB    "];

function goldLight(c,x,y,w,h,color,alpha,halo=false) {
  c.save();
  c.translate(x,y);
  c.scale(w,h);
  c.globalCompositeOperation = "lighter";
  c.globalAlpha = alpha;
  const light = c.createRadialGradient(0,0,0,0,0,1);
  const stops = halo ? [[0,0],[.1,.1],[.31,.88],[.55,.49],[.8,.1],[1,0]]
    : [[0,1],[.18,.86],[.4,.56],[.62,.26],[.8,.09],[1,0]];
  for (const [r,a] of stops) light.addColorStop(r,"rgba("+color+","+a+")");
  c.fillStyle = light;
  c.fillRect(-1,-1,2,2);
  c.restore();
}

function belt(c,{action,dir,x,y},gender) {
  const rear = dir >= 3 && dir <= 5, profile = dir === 2 || dir === 6;
  const sign = dir > 4 ? 1 : -1;
  const turn = dir === 0 || dir === 4 ? 0 : sign;
  const neckX = rear ? x + (dir === 5 ? 12 : -12) : x;
  const neckY = rear ? y + 16 : y;
  const crouching = action === "sit";
  const offset = crouching ? 14 : gender === "f" ? 18 : 19;
  const anchorX = Math.round(neckX * (action === "idle" ? 1 : .72)) + (profile ? turn*2 : 0);
  const anchorY = neckY + offset;
  c.translate(anchorX,anchorY);
  if (rear) {
    stamp(c,-5,-2,band);
    return;
  }
  if (profile) c.scale(sign*.57,1);
  stamp(c,-5,-3,buckle);
  goldLight(c,.5,-.4,12,8,"255,136,18",.46);
  for (const dx of [-2.1,3.1]) goldLight(c,dx,-.7,4.9,2.5,"255,173,43",.48);
  goldLight(c,0,-1.6,3,2.6,"255,228,122",.48);
  goldLight(c,.5,-.4,20,12,"255,144,22",.225,true);
  goldLight(c,.5,-.4,15.2,6,"255,191,44",.105,true);
}

const feathers = [
  "        dd",
  "       dwnd",
  "      dwan",
  "     dwasd",
  "   ddwasndd",
  "  dawasndwd",
  " dwwasdwasd",
  " dwaadwasn",
  "dwaanaasdd",
  "dwandsddwd",
  "dssnssasn",
  " dnsnsnd",
  "  dndd",
];
const clasp = ["  kk  "," bgck ","kgutbk","kctvbk"," bgbk ","  kk  "];
const swordsmanBoots = {
  // Tuned for the base male swordsman. Each frame lists the visible ankle
  // anchors [x,y,side], left and right cuff heights, and the split between feet.
  0: [[-9,-11,-1],[11,-2,1],-14,-9,0],
  1: [null,[5,-2,1],-15,-9,-3],
  2: [null,[-2,-2,1],-10,-12,0],
  4: [[-10,-7,-1],[9,2,1],-13,-6,-1],
  6: [null,[1,-2,-1],-12,-10,0],
  8: [[-10,-3,-1],[10,-5,1],-11,-7,0],
  9: [[-9,-7,-1],[10,-3,1],-13,-9,0],
  10: [[-9,-8,-1],[10,3,1],-12,-7,0],
  11: [[-11,-6,-1],[10,1,1],-8,-8,0],
  12: [[-10,-4,-1],[10,-5,1],-7,-11,0],
  13: [[-9,-2,-1],[10,-7,1],-9,-13,0],
  14: [[-9,4,-1],[10,-8,1],-7,-12,0],
  15: [[-9,1,-1],[10,-6,1],-8,-8,0],
  24: [null,[3,0,1],-9,-9,0],
  25: [null,[7,0,1],-10,-9,-3],
  26: [null,[13,-1,1],-12,-9,0],
  27: [null,[8,-3,1],-7,-10,-3],
  28: [null,[-1,-4,1],-9,-13,0],
  29: [[11,-5,1],[-1,-3,1],-11,-15,3],
  30: [[11,-7,1],[-7,0,1],-9,-14,0],
  31: [[8,-8,1],[-4,1,1],-10,-13,0]
};
const enamel = {
  0xffdebf:0xffffff, 0xebc4a8:0xfffdf7, 0xd7aa91:0xfffbee, 0xc3907a:0xfdf6e5,
  0xae7662:0xebe5e3, 0x8e5e4b:0xe1d8d7, 0x6e4634:0xa59cae, 0x4e2e1c:0x5d5162,
  0xb8a39b:0x7a87a0, 0x85676b:0x51516b, 0xcab7af:0xaac6de, 0xeedfd7:0xf3eeeb,
  0x543640:0x38354d, 0x5c253b:0x372c40
};

// For other palettes keep the original sprite's folds and shading.
function silver(data,i) {
  const rgb = data[i] << 16 | data[i+1] << 8 | data[i+2];
  const value = (data[i]*3 + data[i+1]*6 + data[i+2]) / 10;
  const dye = enamel[rgb] ?? (value < 48 ? 0x373349 : value < 73 ? 0x595775 :
    value < 95 ? 0x9298ad : value < 126 ? 0xc5d3e3 : value < 165 ? 0xe9eef6 : 0xfffbed);
  data[i] = dye >> 16;
  data[i+1] = dye >> 8 & 255;
  data[i+2] = dye & 255;
}

function wing(c,x,y,side) {
  stamp(c,x-side,y-12,feathers,side);
  stamp(c,x-3*side,y-3,clasp,side);
}

// Riders' feet are in stirrups. In the rear view the cape covers them,
// and the crusader's barding hides the lower legs from all directions.
function stirrups(c,{dir,y},job) {
  if (dir === 4 || job === "crusader_peco") return;
  const side = dir > 4 ? -1 : 1;
  const view = Math.min(dir,8-dir);
  if (job === "paladin_peco") {
    if (view === 1 || view === 2) wing(c,side*(view === 1 ? 22 : 16),y+46,side);
    return;
  }
  if (view === 0) {
    for (const d of [-1,1]) wing(c,18*d,y+48,d);
  } else {
    wing(c,[0,4,-6,-13][view]*side,y+(view === 3 ? 56 : 46),side);
  }
}

const robes = new Set(["priest","high_priest","wizard","high_wizard","professor",
  "crusader","soul_linker","gunslinger","alchemist","paladin"]);

// Find the soles once per frame, not during animation. The gap between
// the two legs can move substantially during a stride or a melee attack.
function fitBoots(c,f,x,y,id,pose,job,gender,mounted) {
  if (mounted) return stirrups(c,pose,job);
  const {w,h,ox,oy} = f;
  const {dir,action} = pose;
  const seated = action === "sit";
  if (seated && (job === "acolyte" || (gender === "f" && ["bard","creator","priest"].includes(job)))) return;
  const image = c.getImageData(x,y,w,h);
  const {data} = image;
  const opaque = (a,b) => data[(b*w+a)*4+3] === 255;
  const anchors = [];
  function dye(a,b,top,sole) {
    for (let j = Math.max(0,top); j <= sole; j++) {
      for (let i = a; i < b; i++) if (opaque(i,j)) silver(data,(j*w+i)*4);
    }
  }
  const known = job === "swordsman" && gender === "m" && swordsmanBoots[id];
  if (known) {
    const [left,right,l,r,split] = known;
    dye(0,split+ox,l+oy,h-1);
    dye(split+ox,w,r+oy,h-1);
    if (left) anchors.push(left);
    if (right) anchors.push(right);
  } else {
    const robe = robes.has(job) || (job === "mage" && gender === "m") ||
      (gender === "f" && ["swordsman","acolyte","gypsy"].includes(job));
    const height = seated ? 8 : robe ? 11 : 17;
    const bottom = new Int16Array(w).fill(-1);
    let start = w, end = 0;
    for (let i = 0; i < w; i++) {
      for (let j = h-1; j >= Math.max(h-16,0); j--) {
        if (!opaque(i,j)) continue;
        bottom[i] = j;
        start = Math.min(start,i);
        end = i+1;
        break;
      }
    }
    if (end-start < 6) return;
    const mid = (start+end)/2;
    let split = Math.floor(mid), score = -Infinity;
    for (let i = start+7; i < end-7; i++) {
      const gap = bottom[i] < 0 ? 18 : h-1-bottom[i];
      const value = gap - Math.abs(i-mid)*.7;
      if (value > score) { score = value; split = i; }
    }
    const profile = dir === 2 || dir === 6;
    const separate = end-start >= 20 && (score > 3 || !profile && end-start >= 25);
    const sections = separate ? [[start,split,-1],[split,end,1]] : [[start,end,dir > 4 ? -1 : 1]];
    for (const [a,b,side] of sections) {
      let sole = -1;
      for (let i = a; i < b; i++) sole = Math.max(sole,bottom[i]);
      if (sole < 0) continue;
      const ankle = Math.max(0,sole-Math.min(height-3,9));
      let left = b, right = a;
      for (let i = a; i < b; i++) {
        if (bottom[i] < sole-8 || !opaque(i,ankle)) continue;
        left = Math.min(left,i);
        right = i;
      }
      if (right-left < 3) continue;
      const center = Math.round((left+right)/2);
      dye(Math.max(a,center-10), Math.min(b,center+11), sole-height+1, sole);
      if (dir === 0 || dir === 4 || !separate || side === (dir > 4 ? -1 : 1)) {
        anchors.push([center-ox+3*side,ankle-oy,side]);
      }
    }
  }
  c.putImageData(image,x,y);
  for (const point of anchors) wing(c,...point);
}
