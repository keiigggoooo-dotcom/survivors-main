import {uiText} from "./standalone-ui-text.js";
import {emblem,isGuildWebP} from "./standalone-guild-war-emblem.js";
import createEncoder from "./vendor/webp/webp_enc.js";
import {defaultOptions} from "./vendor/webp/meta.js";

// Use the same lossless encoder on all browsers. A canvas WebP quality
// setting alone is not a portable guarantee of VP8L encoding.
let encoder;
export function loadGuildEncoder(wasmBinary) {
  encoder ??= createEncoder({noInitialRun:true,wasmBinary}).catch(()=>{
    encoder=undefined;
    throw Error(uiText("無法載入 WebP 編碼器，請重新整理後再試。"));
  });
  return encoder;
}

export function encodeGuildPixels(rgba,codec) {
  if (rgba.length!==64*64*4) throw Error(uiText("會徽尺寸必須為 64 × 64。"));
  if (!rgba.some((v,i)=>i%4===3 && v>0)) return null;
  const bytes=codec.encode(rgba,64,64,{...defaultOptions,lossless:1,exact:1,near_lossless:100});
  const pixels=bytes && "webp:"+btoa(String.fromCharCode(...bytes));
  if (!isGuildWebP(pixels)) throw Error(uiText("無法編碼無損 WebP 會徽，請重試。"));
  return pixels;
}

async function decode(file) {
  if (file.size>5*1024*1024) throw Error(uiText("圖片超過 5 MB，請先縮小檔案。"));
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const header=String.fromCharCode(...bytes);
  if (!(header.startsWith("\x89PNG\r\n\x1a\n") || header.startsWith("\xff\xd8\xff") ||
        header.startsWith("BM") || header.startsWith("RIFF") && header.slice(8)==="WEBP")) {
    throw Error(uiText("請選擇 PNG、JPG、WebP 或 BMP 圖片。"));
  }
  let bitmap;
  try { bitmap=await createImageBitmap(file); }
  catch { throw Error(uiText("無法讀取這張圖片，請換一張再試。")); }
  if (bitmap.width*bitmap.height>16777216) {
    bitmap.close();
    throw Error(uiText("圖片解析度過高，請先縮小至 1,600 萬像素以內。"));
  }
  return bitmap;
}

export async function cropGuildEmblem(parent, file, apply) {
  const codec=await loadGuildEncoder();
  const image=await decode(file);
  if (!parent.isConnected) { image.close(); return; }
  const dialog=document.createElement("dialog");
  dialog.className="ro-window guild-crop";
  dialog.setAttribute("aria-label",uiText("裁切會徽"));
  dialog.innerHTML=`
    <div class="ro-title">${uiText("裁切會徽")}</div>
    <div class="guild-crop-body">
      <p>${uiText("拖曳圖片或按方向鍵調整位置。")}</p>
      <div class="guild-crop-images">
        <canvas width="288" height="288" tabindex="0" aria-label="${uiText("裁切範圍")}"></canvas>
        <div>${uiText("會徽預覽")}<div class="guild-crop-large"></div><small>64 × 64</small><div class="guild-crop-icon"></div><small>${uiText("名牌 20 × 20")}</small></div>
      </div>
      <label>${uiText("縮放")}<input type="range" min="1" max="4" step="0.05" value="1"></label>
      <small role="status"></small>
      <div class="guild-row">
        <button type="button" class="ro-btn small">${uiText("重置")}</button>
        <button type="button" class="ro-btn small">${uiText("取消")}</button>
        <button type="button" class="ro-btn small primary">${uiText("套用")}</button>
      </div>
    </div>`;
  const frame=dialog.querySelector("canvas"), zoom=dialog.querySelector("input");
  const [reset,cancel,ok]=dialog.querySelectorAll("button");
  const ctx=frame.getContext("2d"), small=document.createElement("canvas");
  small.width=small.height=64;
  const sample=small.getContext("2d",{willReadFrequently:true});
  sample.imageSmoothingQuality="high";
  let x=image.width/2, y=image.height/2, size, drag, pixels;
  function redraw() {
    size=Math.min(image.width,image.height)/Number(zoom.value);
    x=Math.max(size/2,Math.min(image.width-size/2,x));
    y=Math.max(size/2,Math.min(image.height-size/2,y));
    for (const target of [ctx,sample]) {
      const width=target.canvas.width;
      target.clearRect(0,0,width,width);
      target.imageSmoothingEnabled=size>width;
      target.drawImage(image,x-size/2,y-size/2,size,size,0,0,width,width);
    }
    let error;
    try { pixels=encodeGuildPixels(sample.getImageData(0,0,64,64).data,codec); }
    catch (e) { pixels=null; error=e.message; }
    ok.disabled=!pixels;
    dialog.querySelector('[role="status"]').textContent=pixels ?
      uiText("無損 WebP，保留全彩與半透明。套用後仍需送審。") : error || uiText("裁切範圍全透明，請移動或縮放圖片。");
    for (const preview of dialog.querySelectorAll(".guild-crop-large,.guild-crop-icon")) {
      preview.replaceChildren(...(pixels ? [emblem(0,pixels)] : []));
    }
  }
  zoom.oninput=redraw;
  frame.onpointerdown=e=>{
    if (!e.isPrimary || e.button!==0) return;
    frame.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,left:e.clientX,top:e.clientY,x,y};
  };
  frame.onlostpointercapture=()=>{ drag=null; };
  frame.onpointermove=e=>{
    if (drag?.id!==e.pointerId) return;
    const scale=size/frame.getBoundingClientRect().width;
    x=drag.x-(e.clientX-drag.left)*scale;
    y=drag.y-(e.clientY-drag.top)*scale;
    redraw();
  };
  frame.onkeydown=e=>{
    const delta={ArrowUp:[0,1],ArrowDown:[0,-1],ArrowLeft:[1,0],ArrowRight:[-1,0]}[e.key];
    if (!delta) return;
    e.preventDefault();
    x+=delta[0]*size/64;
    y+=delta[1]*size/64;
    redraw();
  };
  reset.onclick=()=>{ zoom.value="1"; x=image.width/2; y=image.height/2; redraw(); };
  // A native close event runs later, possibly after the next file opens.
  // Retire the current canvas and image before returning to the picker.
  function dismiss() {
    dialog.close();
    dialog.remove();
    image.close();
  }
  cancel.onclick=dismiss;
  dialog.oncancel=e=>{ e.preventDefault(); dismiss(); };
  ok.onclick=()=>{ if (pixels) { apply(pixels); dismiss(); } };
  parent.append(dialog);
  redraw();
  dialog.showModal();
}
