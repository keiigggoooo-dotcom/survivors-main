const shapes = [
  ["北星","M11 4h2v3h2v2h3v1h2v2h-4v2h-2v3h-1v2h-2v-2h-1v-3H8v-2H4v-2h2V9h3V7h2z"],
  ["王冠","M5 8h2v2h2v1h1V8h1V6h2v2h1v3h1v-1h2V8h2v5h-2v2H7v-2H5zm3 8h8v2H8z"],
  ["雙翼","M4 6h2v2h3v2h2v6H9v-2H7v-2H5v-2H4zm16 0h-2v2h-3v2h-2v6h2v-2h2v-2h2v-2h1zM11 17h2v2h-2z"],
  ["花紋","M10 5h4v4h2V7h2v5h-3v2h2v2h-4v3h-2v-3H7v-2h2v-2H6V7h2v2h2z"],
];
const colors = [
  ["蔚藍","#315bb4","#dcf6ff"], ["緋紅","#a8354b","#fff1c7"],
  ["翡翠","#167457","#e3ffcb"], ["紫羅蘭","#7641a1","#ffe4fd"], ["琥珀","#86511f","#ffe479"],
];

// The battle service and its public page share this module, so the game supplies
// the translator instead of this module importing one.
let translate = label => label;
export const setEmblemTranslator = run => { translate = run; };

// One static lossless WebP chunk, no paths, metadata, animation or extra frames.
// The tagged base64 field is shared by the client, battle service and history.
export function isGuildWebP(value) {
  if (typeof value!=="string" || !value.startsWith("webp:") || value.length>27313) return false;
  const data=value.slice(5);
  if (data.length<44 || data.length%4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return false;
  const size=data.length/4*3-(data.endsWith("==")?2:data.endsWith("=")?1:0);
  if (size>20480 || size%2) return false;
  const h=atob(data.slice(0,36));
  const u32=i=>h.charCodeAt(i)+256*h.charCodeAt(i+1)+65536*h.charCodeAt(i+2)+16777216*h.charCodeAt(i+3);
  const chunk=u32(16);
  // Width and height minus one occupy 14 bits each. Only the alpha flag may vary.
  return h.slice(0,4)==="RIFF" && u32(4)===size-8 && h.slice(8,16)==="WEBPVP8L" &&
    20+chunk+chunk%2===size && h.charCodeAt(20)===47 && (u32(21)&~0x10000000)===(63|(63<<14)) &&
    (chunk%2===0 || atob(data.slice(-4)).endsWith("\0"));
}

// Read existing 24 × 24 designs and settled rounds without re-encoding them.
function legacyPixels(value) {
  return typeof value==="string" && value.length===444 &&
    !/[^A-Za-z0-9+/]/.test(value) && value.slice(60)!=="A".repeat(384);
}

export function validGuildPixels(value) {
  return isGuildWebP(value) || legacyPixels(value);
}

function pixelArt(value) {
  const bytes=atob(value);
  const paths=Array(16).fill("");
  for(let y=0;y<24;y++){
    const colour=x=>{
      const n=bytes.charCodeAt(45+y*12+(x>>1));
      return x%2 ? n&15 : n>>4;
    };
    for(let x=0;x<24;){
      const slot=colour(x);
      let end=x+1;
      while(end<24 && colour(end)===slot)end++;
      if(slot)paths[slot]+="M"+x+" "+y+"H"+end+"v1H"+x+"Z";
      x=end;
    }
  }
  const layers=[];
  for(let i=1;i<=15;i++){
    if(!paths[i])continue;
    const hex=Array.from(bytes.slice(3*i-3,3*i),c=>c.charCodeAt(0).toString(16).padStart(2,"0")).join("");
    layers.push(["#"+hex,paths[i]]);
  }
  return {label:translate("自訂會徽"),custom:true,layers};
}

// The South Gate flags and UI badges use the same approved artwork.
export function guildEmblemArt(index,pixels) {
  if (!Number.isInteger(index) || index < 0 || index >= colors.length * shapes.length) return null;
  if (isGuildWebP(pixels)) return {label:translate("自訂會徽"),custom:true,src:"data:image/webp;base64,"+pixels.slice(5)};
  if (legacyPixels(pixels)) return pixelArt(pixels);
  const [shape, path] = shapes[index % shapes.length];
  const [color, base, ink] = colors[Math.floor(index / shapes.length)];
  return {
    label: translate(color + shape),
    layers: [
      ["#283756", "M1 2h22v13h-2v3h-3v2h-3v2H9v-2H6v-2H3v-3H1z"],
      [base, "M2 3h20v11h-2v3h-3v2h-3v2h-4v-2H7v-2H4v-3H2z"],
      [ink, path],
    ],
  };
}

export function emblem(index,pixels) {
  const art = guildEmblemArt(index,pixels);
  if (art?.src) {
    const img=document.createElement("img");
    img.className="guild-crest guild-custom";
    img.alt=art.label;
    img.draggable=false;
    img.onerror=()=>img.replaceWith(emblem(index));
    img.src=art.src;
    return img;
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("role", "img");
  svg.classList.add("guild-crest");
  if (art) {
    if(art.custom)svg.classList.add("guild-custom");
    svg.setAttribute("aria-label", art.label);
    for (const [color, path] of art.layers) {
      const layer = document.createElementNS(svg.namespaceURI, "path");
      layer.setAttribute("fill", color);
      layer.setAttribute("d", path);
      svg.append(layer);
    }
  }
  return svg;
}
