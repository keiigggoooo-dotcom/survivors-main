import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {encodeGuildPixels,loadGuildEncoder} from "../ro-survivors-frontend-2026-12-02/standalone-guild-emblem-editor.js";
import {validGuildPixels,isGuildWebP,guildEmblemArt} from "../ro-survivors-frontend-2026-12-02/standalone-guild-war-emblem.js";
import {castleBanner} from "../ro-survivors-frontend-2026-12-02/standalone-town-banners.js";

const codec=await loadGuildEncoder(readFileSync(new URL("../ro-survivors-frontend-2026-12-02/vendor/webp/webp_enc.wasm",import.meta.url)));
const art=new Uint8ClampedArray(64*64*4);
for(let i=0;i<4096;i++)art.set([i%256,Math.floor(i/64)*4,(17*i)%256,i%255+1],i*4);
const pixels=encodeGuildPixels(art,codec);

test("64px custom emblems use a single VP8L chunk with the alpha flag",()=>{
  assert.ok(isGuildWebP(pixels) && validGuildPixels(pixels));
  const bytes=Buffer.from(pixels.slice(5),"base64");
  assert.equal(bytes.toString("ascii",8,16),"WEBPVP8L");
  assert.equal(bytes.readUInt32LE(21),63|(63<<14)|(1<<28));
  assert.equal(encodeGuildPixels(new Uint8ClampedArray(64*64*4),codec),null);
  assert.throws(()=>encodeGuildPixels(new Uint8ClampedArray(24*24*4),codec));
  const owner={name:"星光旅團",emblem:1,pixels};
  const banner=castleBanner({now:1,end:2,owner});
  assert.deepEqual(banner,owner);
  assert.equal(guildEmblemArt(banner.emblem,banner.pixels).src,"data:image/webp;base64,"+pixels.slice(5));
});

test("legacy 24px pixel art remains readable in archived results",()=>{
  const bytes=Buffer.alloc(333);
  bytes.set([1,2,3,255,0,128]);
  bytes[45]=1;
  bytes[46]=16;
  bytes[332]=2;
  const legacy=bytes.toString("base64");
  assert.ok(validGuildPixels(legacy));
  assert.ok(!isGuildWebP(legacy));
  assert.deepEqual(guildEmblemArt(1,legacy).layers,[["#010203","M1 0H3v1H1Z"],["#ff0080","M23 23H24v1H23Z"]]);
});

test("reject lossy, animated, oversized, extra-chunk and wrong-dimension containers",()=>{
  const corrupt=(at,value)=>{
    const bytes=Buffer.from(pixels.slice(5),"base64");
    bytes[at]=value;
    return "webp:"+bytes.toString("base64");
  };
  for(const bad of [null,{},123,"A".repeat(444),"/".repeat(445),"/".repeat(443)+"\n",
    "<svg>".padEnd(444,"A"),"data:image/svg+xml".padEnd(444,"/"),"webp:"+"A".repeat(28000),
    pixels+"AAAA",pixels.slice(0,-4),corrupt(0,65),corrupt(15,32),corrupt(15,88),corrupt(20,48),
    corrupt(21,62),corrupt(23,7),corrupt(24,32),corrupt(19,2)]){
    assert.equal(validGuildPixels(bad),false);
    assert.deepEqual(guildEmblemArt(3,bad),guildEmblemArt(3));
  }
});
