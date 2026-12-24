// TW PC Level99AuraTable: EF_LEVEL99 (200) + EF_LEVEL99_ORB1 (976).
// Source paths and checksums for the lossless PNGs are in fxtex/level99-sources.json.
const textures = ["pikapika2", "ring_blue", "whitelight"];

async function loadImage(name) {
  const image = new Image();
  image.src = new URL(`./assets/fxtex/tex_${name}.png`, import.meta.url).href;
  await image.decode();
  return image;
}

// Each instance has a flat glow and fringe, three flared strips and a set of
// camera-facing orbs. Only the player's origin and opacity change on the CPU.
function geometryFor({InstancedBufferGeometry, InstancedBufferAttribute, Attribute}, capacity) {
  const points = [], indices = [];
  function strip(layer, segments) {
    for (let i = 0; i <= segments; i++) {
      const n = points.length / 3;
      points.push(i/segments, 0, layer, i/segments, 1, layer);
      if (i) indices.push(n-2,n-1,n, n,n-1,n+1);
    }
  }
  strip(0,1);
  strip(1,1);
  for (let i = 2; i < 5; i++) strip(i,20);
  for (let i = 5; i < 17; i++) strip(i,1);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position",new Attribute(new Float32Array(points),3));
  geometry.setAttribute("origin",new InstancedBufferAttribute(new Float32Array(capacity*4),4));
  return geometry;
}

const vertexShader = `
  uniform vec3 camRight, camUp, camBack;
  uniform float seconds;
  attribute vec4 origin;
  varying vec2 tex;
  varying vec4 tint;
  varying float layer;
  void main() {
    layer = position.z;
    tex = position.xy;
    vec3 point = origin.xyz;
    if (layer < 1.5) {
      float a = layer * .4014;
      float width = 99. + 13. * layer + (layer * 2. - 1.) * 5. * cos(seconds * 2.0944);
      point.xz += mat2(cos(a),sin(a),-sin(a),cos(a)) * (tex - .5) * width;
      point += camBack * 17.;
      tint = vec4(1.);
    } else if (layer < 4.5) {
      float band = layer - 2.;
      float a = seconds * (2.0944 + band * .6981) + band * 1.5708 + tex.x * 5.4978;
      float rise = (37. - band * 3.) * (.52 + .48 * tex.x) * tex.y;
      float radius = 19. + band * 1.5 + rise * (.64 + .1 * band);
      point.xz += vec2(cos(a),sin(a)) * radius;
      point.y += rise;
      point += camBack * 19.;
      tex.y = 1. - tex.y;
      tint = vec4(.95,1.,1.,.44);
    } else {
      float i = layer - 5.;
      float age = fract(i * .618 + seconds * (.29 + .036 * mod(i,3.)));
      float a = i * 2.4 + .31 * sin(seconds * 1.6 + i);
      float radius = 28. + 6. * sin(i * 1.37 + age * 3.);
      point.xz += vec2(cos(a),sin(a)) * radius;
      point.y += age * (68. + 15. * mod(i,4.));
      float size = 6. + 1.6 * mod(i,3.);
      point += camBack * 25. + (camRight * (tex.x - .5) + camUp * (tex.y - .5)) * size;
      tint = vec4(.81,.99,1.,smoothstep(0.,.13,age) * (1. - smoothstep(.58,1.,age)));
    }
    tint.a *= origin.w;
    gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.);
  }`;

const fragmentShader = `
  uniform sampler2D baseLight, blueBand, orb;
  varying vec2 tex;
  varying vec4 tint;
  varying float layer;
  void main() {
    vec4 image;
    if (layer < 1.5) {
      // The old PC glow has a continuous white center. Let the bitmap's
      // spokes break up the pale cyan fringe without cutting into that center.
      float r = length(tex - .5) * 2.;
      vec3 rays = texture2D(baseLight,tex).rgb;
      float light = max(rays.g,rays.b);
      if (layer < .5) {
        float core = 1. - smoothstep(.44,.70,r - .07 * light);
        float edge = 1. - smoothstep(.55,.86,r - .09 * light);
        vec3 color = mix(vec3(.51,.94,1.),vec3(1.),core);
        image = vec4(color, min(1.,.8 * edge + .33 * core + .42 * light));
      } else {
        image = vec4(mix(vec3(.52,.98,1.), vec3(1.),rays.b), light * .66);
      }
    } else if (layer < 4.5) {
      image = texture2D(blueBand,tex);
      image.rgb = mix(image.rgb,vec3(1.),.66);
    } else {
      float r = length(tex - .5) * 2.;
      float spot = texture2D(orb,tex).a;
      float rim = 1. - smoothstep(.04,.22,abs(r - .34));
      image = vec4(vec3(1.),.65 * spot + .72 * rim);
    }
    gl_FragColor = image * tint;
  }`;

function createBatch(lobby, resources, images) {
  const {Mesh, Texture, Material, DoubleSide} = resources;
  const {scene, shared} = lobby.world3d;
  const maps = images.map(image => {
    const texture = new Texture(image);
    texture.flipY = false;
    return texture;
  });
  const {camRight, camUp, camBack} = shared;
  const material = new Material({
    vertexShader, fragmentShader, transparent:true, depthWrite:false, side:DoubleSide,
    forceSinglePass:true,
    uniforms:{camRight,camUp,camBack, seconds:{value:0},
      baseLight:{value:maps[0]}, blueBand:{value:maps[1]}, orb:{value:maps[2]}},
  });
  const mesh = new Mesh(geometryFor(resources,32), material);
  mesh.name = "base-99-aura";
  mesh.frustumCulled = false;
  // Draw after ground shadows (1) and before the avatar (2), even when seated.
  mesh.renderOrder = 1.9;
  mesh.visible = false;
  scene.add(mesh);
  lobby.cleanup.push(() => {
    scene.remove(mesh);
    mesh.geometry.dispose();
    material.dispose();
    for (const map of maps) map.dispose();
  });

  let count = 0;
  function add(view, alpha) {
    let origins = mesh.geometry.attributes.origin;
    if (count === origins.count) {
      const old = mesh.geometry;
      mesh.geometry = geometryFor(resources,count*2);
      mesh.geometry.attributes.origin.array.set(origins.array);
      origins = mesh.geometry.attributes.origin;
      old.dispose();
    }
    origins.setXYZW(count++,view.x,lobby.world3d.heightAt(view.x,view.y)+(view.groundLift ?? 0),view.y,alpha);
  }
  function flush(quality) {
    mesh.visible = count > 0;
    mesh.geometry.instanceCount = count;
    if (!count) return;
    const origins = mesh.geometry.attributes.origin;
    origins.clearUpdateRanges();
    origins.addUpdateRange(0,count*4);
    origins.needsUpdate = true;
    material.uniforms.seconds.value = performance.now()/1000;
    mesh.geometry.setDrawRange(0,mesh.geometry.index.count - (quality === "low" ? 6*6 : 0));
    count = 0;
  }
  return {add,flush};
}

export function createTownAuras(lobby, resources) {
  let batch, disposed = false, pending = false, retryAt = 0;
  lobby.cleanup.push(() => { disposed = true; });
  function add({look,player}) {
    if (look?.aura99 !== true || !player || player.dead || !player.view.visible || !player.sprite.visible) return;
    const alpha = player.view.alpha * player.sprite.alpha;
    if (!(alpha > 0)) return;
    if (batch) return batch.add(player.view,alpha);
    if (pending || performance.now() < retryAt) return;
    pending = true;
    Promise.all(textures.map(loadImage)).then(images => {
      if (!disposed) batch = createBatch(lobby,resources,images);
    }).catch(() => { retryAt = performance.now()+10000; }).finally(() => { pending = false; });
  }
  return quality => {
    if (disposed) return;
    if (quality !== "off") {
      for (const peer of lobby.others.values()) add(peer);
      add(lobby);
    }
    batch?.flush(quality);
  };
}
