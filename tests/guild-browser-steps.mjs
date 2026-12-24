import {PNG} from "pngjs";
import assert from "node:assert/strict";

async function submitLogin(page,account) {
  const cloud = page.locator("#cloud-save");
  await page.locator("#game-guild").getByRole("button",{name:"前往登入"}).click();
  await cloud.locator('input[name="email"]').fill(account.email);
  await cloud.locator('input[name="password"]').fill("fixture-password");
  await cloud.locator('input[name="password"]').press("Enter");
}

async function login(page,account) {
  await submitLogin(page,account);
  await page.locator("#game-guild[open]").waitFor();
  assert.ok(await page.locator("#cloud-save").isHidden());
  assert.ok(await page.locator("#game-friends").isHidden());
}

async function verifyFirstLogin(url,device,novice) {
  const page = await device(url,{width:1280,height:900});
  await page.locator("#btn-create").click();
  await page.locator("#cc-name").fill("GuildNovice");
  await page.locator("#cc-ok").click();
  await page.locator("#btn-town").click();
  await page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:60000});
  await page.locator("#loading").waitFor({state:"hidden"});
  await page.setViewportSize({width:390,height:740});
  await page.locator("#town-guild").click();
  const guild=page.locator("#game-guild");
  const cloud=page.locator("#cloud-save");
  const setup=guild.getByRole("button",{name:"設定玩家 ID"});
  await login(page,novice);
  await setup.click();
  await cloud.getByRole("button",{name:"取消",exact:true}).click();
  await setup.click();
  const id=cloud.locator('input[name="playerId"]');
  await id.fill("alice_hero");
  await id.press("Enter");
  await cloud.getByText(/這個玩家 ID 已有人使用/).waitFor();
  assert.ok(await guild.isHidden());
  await id.fill("guild_new");
  await id.press("Enter");
  await guild.getByText("加入公會",{exact:true}).waitFor();
  assert.ok(await cloud.isHidden());
  assert.ok(await page.locator("#game-friends").isHidden());
  await page.locator("#pb-name").getByText(/guild_new/).waitFor();
  assert.ok(await page.locator("#charselect").isVisible());
  assert.equal(await page.locator("#slots").getByText("GuildNovice").count(), 0);
  // Town actions need a character from the account, never the departed guest.
  await guild.getByRole("button",{name:"關閉"}).click();
  await page.locator("#btn-create").click();
  await page.locator("#cc-name").fill("GuildMember");
  await page.locator("#cc-ok").click();
  await page.locator("#btn-town").click();
  await page.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:60000});
  await page.locator("#loading").waitFor({state:"hidden"});
  await page.locator("#town-player-id").getByText(/guild_new/).waitFor();
  await page.locator("#town-guild").click();
  await guild.getByRole("button",{name:"創會教學"}).click();
  await guild.getByRole("button",{name:"完成並領取"}).click();
  await guild.getByText("華麗金屬 × 1").waitFor();
  await page.context().close();
  console.log("Guest sign-in, cancelled ID setup, duplicate ID and guild return in South Gate passed.");
}

// The earlier player-ID test saved NewHero for this account. The guest in
// this plaza stays local and must never participate in account reconciliation.
async function verifyGuildSwitch(url,device,account) {
  const page=await device(url,{width:1280,height:900});
  await page.locator("#btn-create").click();
  await page.locator("#cc-name").fill("LocalHero");
  await page.locator("#cc-ok").click();
  await page.locator("#btn-play").click();
  await page.locator("#lobby-guild").click({timeout:60000});
  const guild=page.locator("#game-guild");
  await login(page,account);
  assert.ok(await page.locator("#charselect").isVisible());
  await guild.getByText("加入公會",{exact:true}).waitFor();
  await guild.getByRole("button",{name:"關閉"}).click();
  await page.locator("#slot-info .n").getByText("NewHero").waitFor();
  await page.locator("#pb-exit").click();
  await page.locator("#sp-guest-tab").click();
  await page.locator("#sp-play").click();
  await page.locator("#slot-info .n").getByText("LocalHero").waitFor();
  await page.context().close();
  console.log("Plaza guild login kept the guest separate and loaded the account character.");
}

export async function verifyGuilds({url,device,alice,bob,novice,newcomer,recruit,town,room,war,guildDB}) {
  await verifyFirstLogin(url,device,novice);
  await verifyGuildSwitch(url,device,newcomer);
  const enter = async account => {
    const p = await device(url,{width:1280,height:900},!!war&&account===bob);
    p.setDefaultTimeout(9000);
    await p.locator("#save-guild").click();
    await login(p,account);
    await p.getByText("華麗金屬 × 0").waitFor();
    await p.locator("#guild-close").click();
    await p.locator("#btn-create").click();
    if(war&&account===bob)await p.locator("#cc-jobs .job-btn").nth(1).click();
    await p.locator("#cc-name").fill(account===recruit?"FreeHero":war&&account===bob?"WarMage":"SameHero");
    await p.locator("#cc-ok").click();
    await p.locator("#btn-town").click();
    await p.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:60000});
    await p.locator("#loading").waitFor({state:"hidden"});
    return p;
  };
  const [a,b]=await Promise.all([enter(alice),enter(bob)]);
  const guild=p=>p.locator("#game-guild");
  const requestRow=(p,label)=>guild(p).locator(".guild-row").filter({has:p.getByText(label,{exact:true})});
  const invite=p=>p.locator('#player-menu [data-town-party="guild"]');
  const closeMenu=p=>p.locator('[data-town-party="close"]').click();
  const click=(p,label)=>guild(p).getByRole("button",{name:label,exact:true}).click();
  const screen=async(p,name)=>{
    assert.ok(await guild(p).evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    if(process.env.GUILD_SCREENSHOTS) await p.screenshot({path:process.env.GUILD_SCREENSHOTS+"/"+name+".png"});
  };
  try {
    await b.setViewportSize({width:390,height:740});
    await a.locator(".town-player-name").click();
    assert.equal(await a.locator(".guild-tag").count(),0,"guildless players have no guild line");
    assert.equal(await invite(a).count(),0,"a guildless player cannot recruit");
    await closeMenu(a);
    assert.equal(await a.locator("#town-guild-chat").count(),0);
    await a.locator("#chat-input").fill("無會籍不可公開");
    await a.locator("#chat-input").press("Alt+Enter");
    await a.locator("#chat-log").getByText("請先加入公會。").waitFor();
    assert.equal(await a.locator("#chat-input").inputValue(),"$無會籍不可公開");
    await a.locator("#chat-input").press("Enter");
    assert.ok(!JSON.stringify(town.packets).includes("無會籍不可公開"));
    await a.locator("#chat-input").fill("");
    await a.locator("#chat-input").blur();
    await a.keyboard.press("Alt+g");
    await click(a,"創會教學");
    await click(a,"完成並領取");
    await guild(a).getByText("華麗金屬 × 1").waitFor();
    await click(a,"關閉");
    await a.locator("#chat-input").fill('/guild "星光旅團"');
    await a.locator("#chat-input").press("Enter");
    await guild(a).getByPlaceholder(/公會名稱（/).waitFor();
    assert.equal(await guild(a).getByPlaceholder(/公會名稱（/).inputValue(),"星光旅團");
    assert.equal(await guild(a).locator("h3").first().textContent(),"創立公會");
    assert.equal(await guild(a).locator('input[type="file"]').count(),0);
    await guild(a).getByText(/達到 Lv.2 後可上傳/).waitFor();
    await screen(a,"create");
    await click(a,"緋紅王冠");
    assert.ok(!JSON.stringify(town.packets).includes("/guild"));
    await click(a,"建立公會");
    await click(a,"確認創立");
    await guild(a).getByText("星光旅團",{exact:true}).waitFor();
    await guild(a).getByText("公會 Lv.1",{exact:true}).waitFor();
    await guild(a).locator(".guild-heading .guild-merit").getByText("可用戰功 0",{exact:true}).waitFor();
    assert.ok(await guild(a).locator(".guild-heading").evaluate(node=>{
      const box=key=>node.querySelector(key).getBoundingClientRect();
      return box(".guild-identity").right<=box(".guild-war-entry").left&&box(".guild-merit").bottom<=box("#guild-war-open").top;
    }));
    assert.equal(await guild(a).locator('input[type="file"]').count(),0);
    await screen(a,"guild");
    const help=guild(a).getByRole("button",{name:"公會經驗來源",exact:true});
    const sources=guild(a).locator("#guild-xp-sources");
    assert.equal(await help.getAttribute("aria-expanded"),"false");
    assert.ok(await sources.isHidden());
    await help.press("Enter");
    assert.ok(await sources.isVisible());
    assert.deepEqual(await sources.locator("dd").allTextContents(),["+5","+1","+10","+1"]);
    await help.press("Escape");
    assert.ok(await sources.isHidden());
    assert.ok(await guild(a).isVisible());
    if(war) {
      const {verifyWar}=await import("./guild-war-browser-steps.mjs");
      return await verifyWar({a,b,alice,bob,guildDB,war,click,guild,screen});
    }
    assert.equal(await guild(a).locator('input[type="checkbox"]').count(),0,"no nameplate toggle for leaders");
    await click(a,"關閉");
    for (const label of [a.locator(".lobby-name.self"), b.locator(".town-player-name")]) {
      await label.getByText("星光旅團 [會長]",{exact:true}).waitFor();
      assert.ok(await label.evaluate(node => {
        const bounds = text => {
          const range = document.createRange();
          range.selectNodeContents(text);
          return range.getBoundingClientRect();
        };
        const name = bounds(node.firstChild);
        const guild = bounds(node.querySelector(".guild-name"));
        const title = bounds(node.querySelector(".guild-tag").lastChild);
        const crest = node.querySelector(".guild-crest");
        const slot = crest.getBoundingClientRect();
        const shield = crest.querySelector("path").getBoundingClientRect();
        return slot.width === 20 && slot.height === 20 &&
          Math.abs(shield.width - 20) < .01 && Math.abs(shield.height - 20) < .01 &&
          Math.abs(name.left - shield.right - 4) < .01 && Math.abs(guild.left - shield.right - 4) < .01 &&
          guild.top > name.top &&
          Math.abs(guild.top - title.top) < 1 && title.left > guild.right;
      }), "a 20px crest sits 4px left of both the name and the guild [role] line");
    }
    await screen(a,"nameplate");
    await screen(b,"nameplate-mobile");
    // Exercise the picker at phone width, including a real decode, cropping,
    // a local draft, server round trip and another player's presence update.
    const viewport=a.viewportSize();
    await a.setViewportSize({width:320,height:640});
    await a.locator("#town-guild").click();
    const header=guild(a).locator(".guild-heading");
    await header.waitFor();
    assert.ok(await header.evaluate(node=>{
      const box=key=>node.querySelector(key).getBoundingClientRect();
      return node.scrollWidth<=node.clientWidth+1&&box(".guild-identity").bottom<=box(".guild-war-entry").top&&
        box(".guild-merit").right<=box("#guild-war-open").left;
    }),"narrow guild headers keep the balance and war button together below the identity");
    if(process.env.GUILD_SCREENSHOTS)await header.screenshot({path:process.env.GUILD_SCREENSHOTS+"/merit-heading-narrow.png"});
    const chest=p=>guild(p).locator(".guild-chest");
    const buy=(p,n)=>chest(p).getByRole("button",{name:new RegExp("^開 "+n+" 箱")});
    await click(a,"寶箱");
    await chest(a).getByText("神器材料寶箱",{exact:true}).waitFor();
    assert.ok(await buy(a,1).isDisabled() && await buy(a,10).isDisabled());
    assert.deepEqual(await chest(a).locator("tbody td:nth-child(2)").allTextContents(),["53%","20%","20%","5%","2%"]);
    assert.ok(await guild(a).locator("#guild-content").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await screen(a,"artifact-chest-narrow");
    await click(a,"神器租借");
    assert.equal(await guild(a).locator(".guild-artifact").count(),5);
    assert.doesNotMatch(await guild(a).locator(".guild-artifacts").innerText(),/掉寶加成|多得一件/);
    await guild(a).locator('[data-item="1530"]').getByText(/造成的傷害 \+10%/).waitFor();
    await guild(a).locator('[data-item="5022"]').getByText(/減傷 10%/).waitFor();
    await guild(a).locator('[data-item="2629"]').getByText(/STR、INT、DEX 各 \+15/).waitFor();
    await guild(a).locator('[data-item="2410"]').getByText(/移動速度 \+12%、最大生命 \+12%/).waitFor();
    await guild(a).locator('[data-item="2630"]').getByText(/六圍各 \+8/).waitFor();
    assert.equal(await guild(a).locator(".guild-artifacts > .guild-recipe span").count(),4);
    assert.equal(await guild(a).locator(".guild-recipe-extra").count(),1);
    await guild(a).locator('[data-item="5022"] .guild-recipe-extra').getByText(/太陽神的象徵0\/1/).waitFor();
    assert.ok(await guild(a).locator("#guild-content").evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await screen(a,"guild-artifacts-narrow");
    await click(a,"材料寶箱");
    await click(a,"情報");
    await a.setViewportSize({width:390,height:740});
    await click(a,"簽到 +5");
    await guild(a).getByText("5 / 50 EXP",{exact:true}).waitFor();
    assert.ok(await guild(a).getByRole("button",{name:"今日已簽到"}).isDisabled());
    assert.ok(await sources.isHidden());
    await screen(a,"guild-xp-closed");
    await help.click();
    assert.equal(await help.getAttribute("aria-expanded"),"true");
    await sources.getByText("今日 0 / 5 次").waitFor();
    await screen(a,"guild-xp-open");
    await help.click();
    assert.ok(await sources.isHidden());
    await guild(a).getByText("更換會徽").click();
    assert.equal(await guild(a).locator('input[type="file"]').count(),0);
    assert.equal(await guild(a).locator(".guild-choices button").count(),20);
    await screen(a,"level-1-mobile");
    guildDB.warProgress(alice,4,5);
    await click(a,"重新整理");
    await guild(a).getByText("公會 Lv.2",{exact:true}).waitFor();
    await guild(a).getByText("0 / 100 EXP",{exact:true}).waitFor();
    await guild(a).locator(".guild-heading").getByText("可用戰功 25",{exact:true}).waitFor();
    const tech=(p,id)=>guild(p).locator('[data-node="'+id+'"]');
    await click(a,"研發");
    await guild(a).getByText("可用 0 點",{exact:true}).waitFor();
    assert.ok(await guild(a).getByRole("button",{name:"Lv.3 開放"}).isDisabled());
    assert.equal(await guild(a).locator(".tree-board .talent").count(),5);
    assert.ok(await tech(a,"guardian").isDisabled());
    await tech(a,"guardian").getByText("尚未開放").waitFor();
    guildDB.reportProgress({guild:guildDB.rpc("ro_guild_snapshot",alice).guild.war_merit.guild,
      start:1800000,captures:10,kills:0});
    await guild(a).getByText("可用 1 點",{exact:true}).waitFor();
    await a.setViewportSize({width:320,height:640});
    await screen(a,"research-narrow");
    assert.ok(await guild(a).locator("#guild-content").evaluate(el=>
      el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1));
    await click(a,"研發 1 點");
    await click(a,"取消");
    await guild(a).getByText("可用 1 點",{exact:true}).waitFor();
    await click(a,"研發 1 點");
    await click(a,"確認研發");
    await tech(a,"expand").getByText("1/4").waitFor();
    assert.ok(await guild(a).getByRole("button",{name:"點數不足"}).isDisabled());
    await a.setViewportSize({width:390,height:740});
    await click(a,"情報");
    await guild(a).getByText("1 / 13 人",{exact:true}).waitFor();
    await guild(a).locator(".guild-heading").getByText("可用戰功 25",{exact:true}).waitFor();
    await guild(a).getByText("更換會徽").click();
    await screen(a,"level-2-mobile");
    const upload=guild(a).locator('input[type="file"]');
    const put=buffer=>upload.setInputFiles({name:"crest.png",mimeType:"image/png",buffer});
    await put(Buffer.from("<svg/>"));
    await guild(a).getByRole("alert").filter({hasText:"PNG"}).waitFor();
    const png=new PNG({width:128,height:64});
    png.data.fill(0);
    const crop=guild(a).locator(".guild-crop");
    await put(PNG.sync.write(png));
    await crop.getByText(/全透明/).waitFor();
    assert.ok(await crop.getByText("套用").isDisabled());
    await click(a,"取消");
    for(let y=0;y<64;y++)for(let x=0;x<128;x++){
      const d=Math.abs(x-64)+Math.abs(y-32);
      if(d<=31) png.data.set(d===31?[50,80,100,128]:d>27?[29,55,112,255]:
        d<=11?[255,244-3*d,120-2*d,255]:[20+y,180-y,120+x,255],4*(y*128+x));
    }
    await put(PNG.sync.write(png));
    const preview=crop.locator(".guild-crop-icon .guild-custom");
    await preview.waitFor();
    const original=await preview.getAttribute("src");
    assert.match(original,/^data:image\/webp;base64,/);
    assert.deepEqual(await preview.evaluate(async img=>{
      await img.decode();
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=64;
      const ctx=canvas.getContext("2d");
      ctx.drawImage(img,0,0);
      const data=ctx.getImageData(0,0,64,64).data;
      return [img.naturalWidth,img.naturalHeight,img.width,img.height,
        new Set(new Uint32Array(data.buffer)).size>256,data[4*(32*64+1)+3]];
    }),[64,64,20,20,true,128]);
    assert.equal(await crop.locator(".guild-crop-large img").evaluate(img=>img.width),64);
    await crop.locator("canvas").press("ArrowLeft");
    assert.notEqual(await preview.getAttribute("src"),original);
    await crop.locator("input").press("ArrowRight");
    await click(a,"重置");
    assert.equal(await preview.getAttribute("src"),original);
    assert.ok(await crop.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    await screen(a,"crop-mobile");
    await click(a,"套用");
    await guild(a).locator('.guild-custom-choice [aria-pressed=true]').waitFor();
    assert.equal(await guild(a).locator(".guild-heading .guild-custom").count(),0);
    await screen(a,"custom-mobile");
    assert.equal(await guild(a).getByText("會徽審核",{exact:true}).count(),0);
    await click(a,"送出審核");
    await guild(a).getByText("會徽審核中",{exact:true}).waitFor();
    assert.equal(await b.locator(".town-player-name .guild-custom").count(),0);
    await screen(a,"pending-mobile");
    // Even a reviewer sees no moderation queue in the game. Use the same
    // separate admin RPCs that the independent browser suite exercises.
    await b.locator("#town-guild").click();
    await click(b,"重新整理");
    assert.equal(await guild(b).getByText("會徽審核",{exact:true}).count(),0);
    assert.equal(guildDB.rpc("ro_guild_snapshot",bob).emblem_reviews,undefined);
    const decide=(action,reason="")=>{
      const {items}=guildDB.rpc("ro_emblem_admin_list",bob,{p_view:"pending",p_search:"",p_page:1});
      assert.equal(items[0].pixels,"webp:"+original.split(",")[1]);
      assert.equal(guildDB.rpc("ro_emblem_admin_action",bob,{p_action:action,p_id:items[0].id,p_reason:reason}),"ok");
    };
    decide("reject","請調整圖案後再送審");
    await guild(a).getByText("請調整圖案後再送審").waitFor();
    assert.equal(await guild(a).locator(".guild-heading .guild-custom").count(),0);
    await guild(a).getByText("更換會徽").click();
    await put(PNG.sync.write(png));
    await click(a,"套用");
    await click(a,"送出審核");
    await guild(a).getByText("會徽審核中",{exact:true}).waitFor();
    decide("approve");
    await click(b,"關閉");
    await guild(a).locator(".guild-heading .guild-custom").waitFor();
    await a.locator(".lobby-name.self .guild-custom").waitFor();
    await b.locator(".town-player-name .guild-custom").waitFor();
    assert.equal(await b.locator(".town-player-name .guild-custom").getAttribute("src"),original);
    assert.deepEqual(await b.locator(".town-player-name .guild-custom").evaluate(img=>[img.width,img.height]),[20,20]);
    await screen(b,"custom-peer");
    const progress=guild(a).getByRole("progressbar",{name:"公會升級進度"});
    const battle={guild:guildDB.rpc("ro_guild_snapshot",alice).guild.war_merit.guild,start:3600000};
    guildDB.reportProgress({...battle,captures:72,kills:5});
    await guild(a).getByText("125 / 800 EXP",{exact:true}).waitFor();
    assert.deepEqual(await progress.evaluate(bar=>[bar.value,bar.max]),[125,800]);
    await click(a,"研發");
    await tech(a,"recall").click();
    await click(a,"研發 1 點");
    await click(a,"確認研發");
    await tech(a,"recall").getByText("1/1").waitFor();
    assert.ok(await tech(a,"guardian").isDisabled());
    await tech(a,"crystal_hp").click();
    await guild(a).getByText(/最大生命增加 10%/).waitFor();
    await click(a,"研發 1 點");
    await guild(a).getByText(/花費 1 點研發「水晶生命」/).waitFor();
    await click(a,"取消");
    await tech(a,"crystal_regen").click();
    await guild(a).getByText(/預設由 1% 提至 2%/).waitFor();
    await screen(a,"research-mobile");
    await click(a,"情報");
    await help.click();
    assert.deepEqual(await sources.locator("dd").allTextContents(),["+5","+1","+10","+1"]);
    await help.click();
    await click(a,"重新整理");
    guildDB.reportProgress({...battle,captures:150,kills:5});
    await guild(a).getByText("已達最高等級",{exact:true}).waitFor();
    assert.equal(await progress.evaluate(bar=>bar.position),1);
    assert.equal(await guild(a).getByRole("button",{name:/簽到/}).count(),0);
    await a.setViewportSize(viewport);
    await click(a,"研發");
    await guild(a).getByText("可用 2 點",{exact:true}).waitFor();
    await tech(a,"crystal_hp").click();
    await click(a,"研發 1 點");
    await click(a,"確認研發");
    await tech(a,"crystal_hp").getByText("1/1").waitFor();
    await guild(a).getByText("可用 1 點",{exact:true}).waitFor();
    await guild(a).getByText(/佔領時效果可疊加/).waitFor();
    await screen(a,"research-desktop");
    await tech(a,"crystal_regen").click();
    await click(a,"研發 1 點");
    await click(a,"確認研發");
    await tech(a,"crystal_regen").getByText("1/1").waitFor();
    await guild(a).getByText("可用 0 點",{exact:true}).waitFor();
    await tech(a,"crystal_hp").getByText("1/1").waitFor();
    const {ranks}=guildDB.rpc("ro_guild_snapshot",alice).guild.research;
    assert.equal(ranks.crystal_hp,1);
    assert.equal(ranks.crystal_regen,1);
    await a.setViewportSize({width:390,height:740});
    await screen(a,"research-both");
    await a.setViewportSize(viewport);
    await click(a,"公告");
    assert.equal(await guild(a).getByPlaceholder(/公告內容/).getAttribute("maxlength"),"120");
    await click(a,"關閉");
    console.log("Custom emblem crop, preview, private review, rejection, resubmission, approval and peer badge passed.");
    // A background tab can return with an expired play lease while its
    // independent South Gate connection is still publishing Presence.
    const peerId=await b.locator(".town-player-name").getAttribute("data-peer-id");
    const presenceOfLeader=()=>town.presence(room).find(p=>p.id===peerId);
    const originalBadge=presenceOfLeader().guild;
    assert.ok(originalBadge.emblemId);
    assert.equal(originalBadge.pixels,undefined);
    assert.ok(presenceOfLeader().friendContact);
    await a.evaluate(()=>{
      const now=Date.now;
      Object.defineProperty(navigator,"onLine",{configurable:true,value:false});
      try {
        Date.now=()=>now()+61000;
        document.dispatchEvent(new Event("visibilitychange"));
      } finally { Date.now=now; }
    });
    await a.locator("#cloud-device[open]").waitFor();
    await a.locator("#town-guild-chat").waitFor({state:"detached"});
    for(let i=0;i<100&&presenceOfLeader()?.friendContact;i++)await b.waitForTimeout(30);
    assert.equal(presenceOfLeader()?.friendContact,undefined);
    assert.deepEqual(presenceOfLeader()?.guild,originalBadge);
    assert.equal(presenceOfLeader().guildInvites,undefined);
    for(const label of [a.locator(".lobby-name.self"),b.locator(".town-player-name")]){
      assert.equal(await label.locator(".guild-tag").textContent(),"星光旅團 [會長]");
      assert.ok(await label.locator(".guild-crest").isVisible());
    }
    await screen(b,"nameplate-idle");
    await a.evaluate(()=>{
      delete navigator.onLine;
      window.dispatchEvent(new Event("online"));
    });
    await a.locator("#cloud-device").waitFor({state:"hidden"});
    await a.locator("#town-guild-chat").waitFor();
    console.log("Idle guild name and crest survived lease loss for both players while private guild chat closed.");
    // Before friendship or membership, the reviewer can contact an applicant
    // without exchanging public South Gate messages or granting party rights.
    await b.locator("#town-guild").click();
    await guild(b).getByRole("group",{name:"星光旅團"}).getByRole("button",{name:"申請入會"}).click();
    await a.locator("#town-guild[data-unread]").click();
    await click(a,"成員");
    const review=requestRow(a,"申請入會");
    await review.getByText(bob.display_name,{exact:true}).waitFor();
    assert.deepEqual(await review.locator("button").allTextContents(),["密語","查看","接受","拒絕"]);
    guildDB.setOffline(bob,true);
    await click(a,"重新整理");
    await review.locator("[data-whisper]:disabled").waitFor();
    assert.ok(await review.getByRole("button",{name:"查看"}).isDisabled());
    assert.ok(await review.getByRole("button",{name:"接受"}).isEnabled());
    guildDB.setOffline(bob,false);
    await click(a,"重新整理");
    await review.locator("[data-whisper]:enabled").waitFor();
    await screen(a,"application-desktop");
    for (const width of [320,390]) {
      await a.setViewportSize({width,height:740});
      assert.ok(await review.evaluate(row=>{
        const rects=[...row.querySelectorAll("button")].map(n=>n.getBoundingClientRect());
        return row.scrollWidth<=row.clientWidth+1 && rects.every(r=>r.top===rects[0].top && r.height>=44)
          && rects[0].top>row.querySelector("strong").getBoundingClientRect().bottom;
      }));
    }
    await screen(a,"application-mobile");
    for (let i=0;i<2;i++) {
      await review.getByRole("button",{name:"查看",exact:true}).click();
      await a.locator("#inspect:not(.hidden) #ins-title").getByText(/SameHero/).waitFor();
      await a.locator("#ins-head .gs-total").waitFor();
      if (i===0 && process.env.GUILD_SCREENSHOTS) await a.screenshot({animations:"disabled",path:process.env.GUILD_SCREENSHOTS+"/application-gear.png"});
      await a.locator("#ins-close").click();
      await review.waitFor();
    }
    assert.equal(await guild(b).locator("[data-whisper]").count(),0);
    await click(b,"關閉");
    await review.getByRole("button",{name:"密語"}).click();
    const applicationText="申請確認，明晚能參加嗎？", response="可以，謝謝！";
    const sendApplication=async(p,text)=>{
      await guild(p).locator("#guild-message").fill(text);
      await click(p,"傳送");
      await guild(p).locator(".mine").filter({hasText:text}).getByText("已送達").waitFor();
    };
    await sendApplication(a,applicationText);
    await b.locator("#town-guild[data-unread]").click();
    const respond=guild(b).locator(".guild-application-reply");
    await respond.getByText(alice.handle,{exact:true}).waitFor();
    await screen(b,"application-reply");
    await respond.locator('[data-whisper][data-unread="1"]').click();
    await guild(b).getByRole("log").getByText(applicationText,{exact:true}).waitFor();
    await sendApplication(b,response);
    await guild(a).getByRole("log").getByText(response,{exact:true}).waitFor();
    await screen(a,"application-whisper");
    for (const text of [applicationText,response]) assert.ok(!JSON.stringify(town.packets).includes(text));
    await click(b,"返回申請與邀請");
    await click(b,"撤回");
    await guild(a).locator("#guild-message").waitFor({state:"hidden"});
    await review.waitFor({state:"detached"});
    await respond.waitFor({state:"detached"});
    await click(a,"關閉");
    await click(b,"關閉");
    await a.setViewportSize(viewport);
    console.log("Applicant gear, two-way private messages, phone layout and withdrawal passed.");
    await a.locator(".town-player-name").click();
    assert.equal(await invite(a).textContent(),"邀請入會");
    if(process.env.GUILD_SCREENSHOTS) await a.locator("#player-menu").screenshot({animations:"disabled",path:process.env.GUILD_SCREENSHOTS+"/player-menu.png"});
    await invite(a).click();
    await click(a,"送出邀請");
    const invitation=requestRow(a,"入會邀請");
    await invitation.getByText(bob.display_name,{exact:true}).waitFor();
    assert.equal(await invitation.locator(".guild-crest").count(),0);
    assert.deepEqual(await invitation.locator("button").allTextContents(),["撤回"]);
    await b.locator("#town-guild[data-unread]").waitFor();
    await b.locator("#town-guild").click();
    await requestRow(b,"入會邀請").locator(".guild-custom").waitFor();
    assert.equal(await requestRow(b,"入會邀請").locator("strong").textContent(),"星光旅團");
    const directory=guild(b).getByRole("region",{name:"公會列表"});
    const listing=directory.getByRole("group",{name:"星光旅團"});
    await listing.locator(".guild-custom").waitFor();
    assert.ok(await listing.getByRole("button",{name:"已受邀"}).isDisabled());
    await screen(b,"invite");
    await click(a,"關閉");
    await a.locator(".town-player-name").click();
    await invite(a).waitFor();
    await click(b,"接受");
    await guild(b).locator(".guild-heading").getByText("星光旅團",{exact:true}).waitFor();
    await guild(b).locator(".guild-heading .guild-custom").waitFor();
    assert.equal(await guild(b).locator('input[type="file"]').count(),0);
    await screen(b,"member");
    await invite(a).waitFor({state:"detached"});
    assert.ok(await a.locator("#player-menu").isVisible(),"joining updates an open menu");
    assert.equal(await guild(b).locator('input[type="checkbox"]').count(),0,"no nameplate toggle for members");
    await b.locator(".lobby-name.self .guild-tag").filter({hasText:"星光旅團 [會員]"}).waitFor();
    await a.locator(".town-player-name .guild-tag").filter({hasText:"星光旅團 [會員]"}).waitFor();
    await a.locator("#player-menu").getByText("星光旅團 [會員]",{exact:true}).waitFor();
    if(process.env.GUILD_SCREENSHOTS) await a.locator("#player-menu").screenshot({animations:"disabled",path:process.env.GUILD_SCREENSHOTS+"/member-menu.png"});
    await closeMenu(a);
    await a.locator("#town-guild").click();
    await click(b,"關閉");
    await guild(a).getByText("更換會徽").click();
    await click(a,"緋紅王冠");
    await click(a,"儲存會徽");
    await guild(a).locator('.guild-heading [aria-label="緋紅王冠"]').waitFor();
    await b.locator('.town-player-name [aria-label="緋紅王冠"]').waitFor();
    await click(a,"職位");
    const officer = guild(a).locator(".guild-role").nth(1);
    await officer.getByRole("textbox").fill("新人教官");
    await officer.getByLabel("施放公會技能").check();
    await officer.getByRole("button").click();
    await guild(a).getByText("已儲存職稱與權限。").waitFor();
    await click(a,"成員");
    const person=guild(a).locator(".guild-member").filter({hasText:bob.handle});
    if (!war) {
      await person.getByText(/在線.*SameHero.*普隆德拉南門/).waitFor();
      await person.getByText(bob.display_name,{exact:true}).waitFor();
      const self=guild(a).locator(".guild-member").filter({hasText:alice.handle});
      await self.getByText(/（你）/).waitFor();
      assert.ok(await self.locator(".fr-dot").isVisible());
      assert.equal(await self.locator(".guild-rank").textContent(),"會長");
      assert.equal(await self.locator(".fr-where, [data-whisper]").count(),0);
      await a.setViewportSize({width:390,height:740});
      await screen(a,"member-list");
      const talk=person.getByRole("button",{name:"密語",exact:true});
      const draft=p=>guild(p).locator("#guild-message");
      const history=p=>guild(p).getByRole("log");
      const sendTo=async(p,text)=>{
        await draft(p).fill(text);
        await draft(p).press("Enter");
        const bubble=history(p).getByRole("group",{name:"我",exact:true}).filter({hasText:text});
        await bubble.getByText("已送達",{exact:true}).waitFor();
      };
      await talk.click();
      assert.ok(await person.isHidden() && await guild(a).locator("#guild-tabs").isHidden());
      await guild(a).getByText("還沒有密語").waitFor();
      await guild(a).locator("#guild-whisper-title").getByText(bob.display_name).waitFor();
      await guild(a).locator(".whisper-presence").filter({hasText:/在線.*SameHero.*普隆德拉南門/}).waitFor();
      await screen(a,"whisper-empty");
      const question="等等要一起去打公會戰嗎？", reply="好啊！幾點集合？";
      await draft(a).fill(question);
      await draft(a).dispatchEvent("compositionstart");
      await guild(a).locator("#guild-whisper").dispatchEvent("submit");
      assert.ok(await draft(a).isEditable());
      await draft(a).dispatchEvent("compositionend");
      await draft(a).press("Enter");
      await b.locator("#town-guild[data-unread]").waitFor();
      await b.locator("#town-guild").click();
      const unread=guild(b).locator('.guild-member [data-whisper][data-unread="1"]');
      await unread.waitFor();
      await screen(b,"whisper-unread");
      await unread.click();
      assert.equal(await guild(b).locator("[data-whisper][data-unread]").count(),0);
      await history(b).getByRole("group",{name:alice.handle}).getByText(question).waitFor();
      await sendTo(b,reply);
      await history(a).getByRole("group",{name:bob.display_name}).getByText(reply).waitFor();
      await sendTo(a,"晚上八點，南門見！");
      assert.equal(await history(a).locator("[data-pending]").count(),0);
      const bubbles=await history(a).locator(".whisper-bubble").evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().x));
      assert.ok(bubbles[0]>bubbles[1] && bubbles[2]>bubbles[1]);
      assert.equal(await history(a).locator("time[datetime]").count(),3);
      await screen(a,"member-whisper");
      await a.setViewportSize({width:1280,height:900});
      await screen(a,"whisper-desktop");
      await a.setViewportSize({width:320,height:360});
      await draft(a).fill("尚未送出的草稿");
      // The SQL fixture checks that this marker never appears in a private packet.
      const long="同會密語<b>"+"A".repeat(153);
      await sendTo(b,long);
      await history(a).getByText(long,{exact:true}).waitFor();
      assert.ok(await history(a).evaluate(n=>n.scrollWidth<=n.clientWidth && n.scrollTop>0));
      await history(a).evaluate(n=>n.scrollTop=0);
      await sendTo(b,"我會帶補師");
      await sendTo(b,"到時候見！");
      const latest=guild(a).getByRole("button",{name:"2 則新訊息"});
      await latest.waitFor();
      assert.equal(await history(a).evaluate(n=>n.scrollTop),0);
      await screen(a,"whisper-scroll");
      await latest.click();
      assert.ok(await latest.isHidden());
      assert.ok(await history(a).evaluate(n=>n.scrollHeight-n.scrollTop-n.clientHeight<2));
      assert.equal(await draft(a).inputValue(),"尚未送出的草稿");
      for (const text of [question,reply,long]) assert.ok(!JSON.stringify(town.packets).includes(text));
      await click(b,"關閉");
      await a.setViewportSize({width:390,height:740});
      await a.keyboard.press("Escape");
      await talk.waitFor();
      assert.ok(await talk.evaluate(n=>document.activeElement===n));
      await talk.click();
      assert.equal(await draft(a).inputValue(),"尚未送出的草稿");
      // Fill the remaining history slots without sending a burst through the transport.
      await a.evaluate(async peer=>{
        const {guildService}=await import("./standalone-guilds.js");
        for (let i=0;i<94;i++) await guildService.receiveWhisper(peer,"紀錄 "+i);
      },{self:guildDB.rpc("ro_guild_snapshot",alice).guild.member_id,member:guildDB.rpc("ro_guild_snapshot",bob).guild.member_id});
      assert.equal(await history(a).locator(".whisper-bubble").count(),100);
      await a.route("**/rpc/ro_whisper_send",route=>route.fulfill({json:false}),{times:1});
      await click(a,"傳送");
      await guild(a).getByText(/尚未確認送達/).waitFor();
      assert.equal(await draft(a).inputValue(),"尚未送出的草稿");
      assert.equal(await history(a).getByText("尚未送出的草稿").count(),0);
      assert.equal(await history(a).locator(".whisper-bubble").count(),100);
      assert.equal(await history(a).locator(".whisper-bubble").first().textContent(),question);
      await click(a,"傳送");
      await history(a).getByRole("group",{name:"我",exact:true}).filter({hasText:"尚未送出的草稿"}).getByText("已送達").waitFor();
      assert.equal(await history(a).locator(".whisper-bubble").count(),100);
      assert.equal(await history(a).locator(".whisper-bubble").first().textContent(),reply);
      assert.equal(await draft(a).inputValue(),"");
      await b.locator("#town-guild[data-unread]").click();
      await unread.click();
      await history(b).getByText("尚未送出的草稿",{exact:true}).waitFor();
      await click(b,"關閉");
      await click(a,"返回成員名單");
      await click(a,"關閉");
      // Adding a friendship must reuse the guild conversation while both are in town.
      guildDB.befriend(alice,bob);
      const friendText="從好友名單回覆";
      const friendChat=a.locator("#friend-chat");
      const openFriend=()=>a.locator("#friends-lists li").filter({hasText:bob.handle}).getByRole("button",{name:"密語"}).click();
      await a.locator("#town-friends").click();
      await openFriend();
      await friendChat.getByText(reply,{exact:true}).waitFor();
      await friendChat.locator("input").fill(friendText);
      await friendChat.locator("input").press("Enter");
      await friendChat.locator(".mine").filter({hasText:friendText}).getByText("已送達").waitFor();
      await friendChat.locator("input").fill("兩個入口共用草稿");
      await a.keyboard.press("Escape");
      await a.locator("#friends-close").waitFor();
      await a.locator("#friends-close").click();
      await a.locator("#town-guild").click();
      await click(a,"成員");
      await talk.click();
      assert.equal(await draft(a).inputValue(),"兩個入口共用草稿");
      await history(a).getByText(friendText,{exact:true}).waitFor();
      await click(a,"關閉");
      await b.locator("#town-guild[data-unread]").click();
      await unread.click();
      await history(b).getByText(friendText,{exact:true}).waitFor();
      await click(b,"關閉");
      // Bob's open tab renews its lease every 25s. Hold renewal while Alice
      // checks offline history, even when the extra UI steps cross that tick.
      const reconnect=Promise.withResolvers();
      const pauseRenewal=async route=>{await reconnect.promise; await route.fallback();};
      await b.route("**/rpc/ro_cloud_claim",pauseRenewal);
      const lastOnline=guildDB.setOffline(bob,true);
      await a.reload({waitUntil:"domcontentloaded"});
      await a.locator("#charselect:not(.hidden)").waitFor({timeout:60000});
      await a.locator("#save-friends").click();
      await openFriend();
      await friendChat.getByText(new RegExp(friendText)).waitFor();
      assert.equal(await friendChat.locator(".whisper-bubble").count(),8);
      assert.ok(await friendChat.locator("input").isDisabled());
      if (process.env.GUILD_SCREENSHOTS) await a.screenshot({path:process.env.GUILD_SCREENSHOTS+"/friend-reload.png"});
      await friendChat.getByRole("button",{name:"關閉"}).click();
      await a.locator("#save-guild").click();
      await click(a,"成員");
      await person.locator("time").waitFor();
      assert.equal(await person.locator("time").textContent(),"上次上線 "+lastOnline);
      const lastCharacter=person.getByText(/上次遊玩.*SameHero/);
      assert.ok(await lastCharacter.isHidden());
      for (const width of [320,390]) {
        await a.setViewportSize({width,height:740});
        assert.ok(await person.evaluate(row=>{
          const status=row.querySelector(".fr-where");
          return row.clientHeight<=58 && status.scrollWidth<=status.clientWidth && row.scrollWidth<=row.clientWidth;
        }),"two compact lines with the full last online time at "+width+"px");
      }
      await screen(a,"member-offline");
      await person.locator("summary").click();
      await lastCharacter.waitFor();
      await person.getByText("玩家 ID · "+bob.handle).waitFor();
      await person.getByRole("button",{name:"移除",exact:true}).waitFor();
      await screen(a,"member-expanded");
      await person.locator("summary").click();
      await person.getByRole("button",{name:"查看密語"}).click();
      assert.ok(await guild(a).locator("#guild-message").isDisabled());
      assert.ok(await guild(a).getByRole("button",{name:"傳送",exact:true}).isDisabled());
      await history(a).getByText(reply).waitFor();
      assert.equal(await history(a).locator(".whisper-bubble").count(),8);
      assert.equal(await history(a).getByText(friendText).count(),1);
      assert.equal(await history(a).getByText("已送達").count(),0);
      await screen(a,"whisper-offline");
      await click(a,"返回成員名單");
      guildDB.setOffline(bob,false);
      reconnect.resolve();
      await b.unroute("**/rpc/ro_cloud_claim",pauseRenewal);
      await click(a,"關閉");
      await a.locator("#btn-town").click();
      await a.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:60000});
      await a.locator("#loading").waitFor({state:"hidden"});
      await a.locator("#town-guild").click();
      await click(a,"成員");
      await person.getByText(/在線.*SameHero/).waitFor();
      assert.equal(await person.locator("time").count(),0);
      await a.setViewportSize({width:1280,height:900});
      console.log("One shared guild and friend conversation recovered after reload while the recipient was offline.");
    }
    const c=await enter(recruit);
    await b.locator(".town-player-name").filter({hasText:"FreeHero"}).press("Enter");
    await b.locator("#player-menu").waitFor();
    assert.equal(await invite(b).count(),0,"a regular member cannot recruit a guildless player");
    await person.locator("summary").click();
    await person.locator("select").selectOption("1");
    await person.getByText("指派").click();
    await invite(b).waitFor();
    await closeMenu(b);
    await guild(a).getByPlaceholder("玩家 ID",{exact:true}).fill(recruit.handle);
    await click(a,"邀請入會");
    await invitation.getByText(recruit.handle,{exact:true}).waitFor();
    assert.equal(await invitation.locator("strong").textContent(),recruit.handle);
    await click(a,"撤回");
    await invitation.waitFor({state:"detached"});
    await c.context().close();
    await b.locator("#town-guild").click();
    await guild(b).getByText(/我的職位.*新人教官/).waitFor();
    await a.locator(".town-player-name .guild-tag").filter({hasText:"星光旅團 [新人教官]"}).waitFor();
    assert.equal(await b.locator(".lobby-name.self .guild-tag").textContent(),"星光旅團 [新人教官]");
    assert.deepEqual(await a.locator("#guild-tabs button").allTextContents(),["情報","成員","職位","公告","研發","寶箱"]);
    await click(b,"寶箱");
    await chest(b).getByText(/僅會長可開箱/).waitFor();
    assert.equal(await chest(b).locator("button").count(),0);
    await click(a,"寶箱");
    assert.ok(await buy(a,1).isEnabled() && await buy(a,10).isDisabled());
    await buy(a,1).click();
    await guild(a).getByText(/花費 25 點公會戰功開啟 1 箱/).waitFor();
    await click(a,"取消");
    await chest(a).getByText("可用戰功 25",{exact:true}).waitFor();
    await buy(a,1).click();
    await click(a,"確認開箱");
    // The fixture requests reduced motion. Show the single result immediately.
    const draw=guild(a).locator(".guild-draw");
    const verifyDraw=async count=>{
      const {history,pool}=guildDB.rpc("ro_guild_snapshot",alice).guild.artifact_chest;
      const drops=history[0].drops;
      assert.equal(drops.length,count);
      assert.deepEqual(await draw.locator(".landed b").allTextContents(),
        drops.map(id=>pool.find(item=>item.id===id).name));
      assert.deepEqual(await draw.locator(".landed .fe-reel > img").evaluateAll(
        icons=>icons.map(img=>Number(img.src.split("/").pop().split(".")[0]))),drops);
      assert.equal(await draw.locator(".rare").count(),drops.filter(id=>[7058,7086].includes(id)).length);
      assert.equal(await guild(b).locator(".guild-draw").count(),0);
      await click(a,"完成");
    };
    await guild(a).locator("#guild-status").filter({hasText:/本次獲得 .+ ×1。/}).waitFor();
    assert.equal(await draw.locator(".fe-strip").count(),0);
    await verifyDraw(1);
    for (const p of [a,b]) {
      await chest(p).getByText("可用戰功 0",{exact:true}).waitFor();
      await chest(p).getByText("累積戰功 25",{exact:true}).waitFor();
      await chest(p).getByText(/alice_hero · 1 箱/).waitFor();
    }
    guildDB.reportProgress({...battle,captures:150,kills:5,settled:true});
    await chest(a).getByText("可用戰功 755",{exact:true}).waitFor();
    // The member can read the first receipt later, then see the next one live.
    await click(b,"關閉");
    const announcements=b.locator("#chat-log .chat-line.guild").filter({hasText:"公會寶箱"});
    assert.equal(await b.locator("#chat-log").getByText(/會長 alice_hero 開啟/).count(),0);
    await b.locator("#town-guild-chat").click();
    await announcements.filter({hasText:"會長 alice_hero 開啟 1 箱"}).waitFor();
    await a.emulateMedia({reducedMotion:"no-preference"});
    await buy(a,10).click();
    await guild(a).getByText(/花費 250 點公會戰功開啟 10 箱/).waitFor();
    await click(a,"確認開箱");
    await draw.waitFor();
    assert.equal(await draw.locator(".fe-strip").count(),10);
    assert.equal(await draw.evaluate(e=>e.getAnimations({subtree:true}).filter(a=>a.animationName==="fe-spin").length),10);
    await click(a,"略過動畫");
    await guild(a).locator("#guild-status").filter({hasText:/本次獲得 .*魔法鐵鏈 ×/}).waitFor();
    await verifyDraw(10);
    await a.emulateMedia({reducedMotion:"reduce"});
    const drops=await chest(a).locator(".guild-chest-log > div").first().locator("span").allTextContents();
    await announcements.filter({hasText:"會長 alice_hero 開啟 10 箱，獲得 "+drops.join("、")+"。"}).waitFor();
    assert.equal(await announcements.count(),2);
    await screen(b,"guild-chest-announcements");
    await b.locator("#chat-tabs .general").click();
    assert.equal(await b.locator("#chat-log").getByText(/會長 alice_hero 開啟/).count(),0);
    await b.locator("#town-guild").click();
    await click(b,"寶箱");
    for (const p of [a,b]) {
      await chest(p).getByText("可用戰功 505",{exact:true}).waitFor();
      await chest(p).getByText("累積戰功 780",{exact:true}).waitFor();
      await chest(p).getByText("全會已開 11 箱",{exact:true}).waitFor();
      await chest(p).locator(".guild-chest-log > div").first().getByText(/魔法鐵鏈 ×/).waitFor();
      await chest(p).locator("tbody").getByText("太陽神的象徵",{exact:true}).waitFor();
      const receipt=await chest(p).locator(".guild-chest-log > div").first().locator("span").allTextContents();
      assert.equal(receipt.reduce((n,text)=>n+Number(text.split("×")[1]),0),10);
      const amounts=(await chest(p).locator("tbody td:last-child").allTextContents()).map(Number);
      assert.equal(amounts.reduce((n,x)=>n+x,0),11);
      assert.ok(amounts[3]>0);
      assert.ok(await chest(p).locator("img").evaluateAll(images=>images.every(img=>img.naturalWidth>0)));
      await screen(p,p===a?"artifact-chest-desktop":"artifact-chest-member");
    }
    guildDB.seedGuildMaterials(battle.guild);
    const artifact=(p,id)=>guild(p).locator('.guild-artifact[data-item="'+id+'"]');
    const active=p=>p.evaluate(async()=>(await import("./standalone-guilds.js")).guildService.currentArtifact());
    for (const p of [a,b]) {
      await guild(p).locator("#guild-refresh").click();
      await chest(p).getByText("全會已開 240 箱",{exact:true}).waitFor();
      await click(p,"神器租借");
    }
    assert.equal(await artifact(b,1530).locator("button").count(),0);
    const action=(p,id,name)=>artifact(p,id).getByRole("button",{name,exact:true});
    const visible=async item=>Promise.all([
      a.waitForFunction(id=>window.guildVisual(id,true),item),
      b.waitForFunction(id=>window.guildVisual(id,false),item),
    ]);
    for (const id of [1530,5022,2629,2410,2630]) {
      await action(a,id,"鍛造").click();
      assert.equal(await guild(a).locator(".guild-confirm").getByText(/太陽神的象徵 ×1/).count(),id===5022?1:0);
      await click(a,"確認鍛造");
      await artifact(b,id).getByText("可借 1 件 · 共 1 件",{exact:true}).waitFor();
    }
    await artifact(b,1530).locator("button").click();
    await click(b,"確認租用");
    await artifact(b,1530).getByText(/你 租用中/).waitFor();
    await artifact(a,1530).getByText(/bob_hero 租用中/).waitFor();
    assert.equal(await active(a),undefined);
    assert.equal(await active(b),1530);
    await visible(1530);
    assert.deepEqual(await b.evaluate(()=>window.guildWeaponLooks()),{
      swordsman:true,acolyte:true,merchant:true,monk:true,blacksmith:true,mage:false,archer:false,
    });
    assert.ok(await artifact(b,5022).locator("button").isDisabled());
    await screen(a,"guild-artifacts-leader");
    await screen(b,"guild-artifacts-member");
    await click(b,"關閉");
    const [base,hammer,belt,boots,necklace,helm,actual]=await b.evaluate(()=>window.guildCombatStats());
    assert.deepEqual(actual,hammer);
    for (const key of ["atk","atkRanged","matk"]) assert.equal(hammer[key],base[key]);
    assert.ok(Math.abs(hammer.damage/base.damage-1.10)<1e-10);
    assert.equal(helm.damageReduction,Math.min(.6,base.damageReduction+.10));
    assert.deepEqual(helm.hits,[base.hits[0]-10,base.hits[1]-10,base.hits[2]]);
    for (const key of ["str","int","dex"]) assert.equal(belt[key],base[key]+15);
    for (const key of ["agi","vit","luk"]) assert.equal(belt[key],base[key]);
    const ranged=["double_strafe","arrow_shower"];
    const hybrid=["arcane_shot","fire_arrow","advanced_soul_rend","advanced_acid_bomb",
      "advanced_magic_crasher","advanced_sphere_mine"];
    const strongest=["ruwach","tornado_kick","heel_drop","roundhouse","counter_kick"];
    const power=await b.evaluate(ids=>window.guildBeltPowers(ids),[...ranged,...hybrid,...strongest]);
    assert.deepEqual(power.belt,power.natural,"belt adds each attribute once across the 50-point threshold");
    for (const id of [...ranged,...hybrid]) {
      assert.ok(power.str[id]>power.base[id] && power.dex[id]>power.base[id],id);
      assert.ok(power.physical[id]>Math.max(power.str[id],power.dex[id]),id);
    }
    for (const id of ranged) assert.equal(power.belt[id],power.physical[id],id);
    for (const id of hybrid) assert.ok(power.belt[id]>power.physical[id],id);
    for (const id of strongest) {
      assert.ok(power.belt[id]>power.base[id],id);
      assert.equal(power.belt[id],Math.max(power.str[id],power.int[id]),id);
    }
    assert.equal(boots.speedMult,base.speedMult*1.12);
    assert.ok(Math.abs(boots.maxHp-base.maxHp*1.12)<=1);
    for (const key of ["str","agi","vit","int","dex","luk"]) assert.equal(necklace[key],base[key]+8);
    assert.equal(necklace.exp,base.exp);
    assert.equal(necklace.runExp,base.runExp);
    assert.equal(necklace.discovery,base.discovery);
    await action(a,1530,"收回").click();
    await click(a,"確認收回");
    await b.waitForFunction(()=>!window.guildExpedition(),null,{timeout:20000});
    assert.equal(await active(b),undefined);
    assert.equal(await b.evaluate(()=>window.guildRunDamage()),base.damageMult);
    await b.evaluate(()=>window.guildBack());
    await b.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:60000});
    await b.locator("#town-guild").click();
    await click(b,"寶箱");
    await click(b,"神器租借");
    await artifact(b,1530).getByText("可借 1 件 · 共 1 件",{exact:true}).waitFor();
    await artifact(b,5022).locator("button").click();
    await click(b,"確認租用");
    await b.waitForFunction(()=>window.guildTownHat()===5022);
    await visible(5022);
    // A second helm is forged and rented while Bob is already wearing one.
    await artifact(a,5022).getByText(/bob_hero 租用中/).waitFor();
    await artifact(a,5022).locator(".guild-recipe-extra b").getByText("1/1",{exact:true}).waitFor();
    await action(a,5022,"再鍛造").click();
    await guild(a).getByText(/鍛造第 2 件太陽神頭盔/).waitFor();
    await click(a,"確認鍛造");
    await artifact(b,5022).getByText("可借 1 件 · 共 2 件",{exact:true}).waitFor();
    assert.ok(await action(b,5022,"租用").isDisabled());
    assert.equal(await artifact(b,5022).locator(".guild-recipe-extra b").textContent(),"0/1");
    await action(a,5022,"租用").click();
    await click(a,"確認租用");
    for (const p of [a,b]) {
      await artifact(p,5022).getByText("可借 0 件 · 共 2 件",{exact:true}).waitFor();
      assert.equal(await artifact(p,5022).locator(".guild-loan").count(),2);
      await p.waitForFunction(()=>window.guildTownHat()===5022 && window.guildVisual(5022,true));
      assert.equal(await active(p),5022);
      await artifact(p,5022).locator(".guild-loan").last().scrollIntoViewIfNeeded();
      await screen(p,p===a?"helm-pair-leader":"helm-pair-member");
    }
    assert.equal(await action(b,5022,"收回").count(),0);
    await action(a,5022,"收回").click();
    await guild(a).getByText(/收回 bob_hero 租用的太陽神頭盔/).waitFor();
    await click(a,"確認收回");
    await b.waitForFunction(()=>window.guildTownHat()!==5022 && window.guildVisual(5022,true));
    assert.equal(await active(b),undefined);
    assert.equal(await active(a),5022);
    await artifact(a,5022).getByText("可借 1 件 · 共 2 件",{exact:true}).waitFor();
    await action(a,5022,"歸還").click();
    await click(a,"確認歸還");
    await a.waitForFunction(()=>window.guildTownHat()!==5022);
    await artifact(b,5022).getByText("可借 2 件 · 共 2 件",{exact:true}).waitFor();
    await visible(null);
    console.log("Two active Sun God Helms, targeted recall and independent returns passed.");
    for (const id of [2629,2410,2630]) {
      await artifact(b,id).locator("button").click();
      await click(b,"確認租用");
      await visible(id);
      assert.equal(await active(a),undefined);
      if (id===2410) {
        await artifact(a,id).getByText(/bob_hero 租用中/).waitFor();
        await artifact(a,id).getByRole("button",{name:"收回"}).click();
        await click(a,"確認收回");
      } else if (id===2630) {
        // A guest joins after the broadcast and never opens the guild dialog.
        const guest=await device(url,{width:1024,height:760});
        try {
          await guest.locator("#btn-create").click();
          await guest.locator("#cc-name").fill("Spectator");
          await guest.locator("#cc-ok").click();
          await guest.locator("#btn-town").click();
          await guest.locator('#south-gate-town[data-connection="online"]').waitFor({timeout:60000});
          await guest.waitForFunction(()=>window.guildVisual(2630,true));
          guildDB.shortenRental(battle.guild,id);
          await Promise.all([a,b].map(p=>guild(p).locator("#guild-refresh").click()));
          await guest.waitForFunction(()=>window.guildVisual(null,true));
        } finally {
          await guest.context().close();
        }
      } else {
        await artifact(b,id).locator("button").click();
        await click(b,"確認歸還");
      }
      await visible(null);
      await artifact(a,id).getByText("可借 1 件 · 共 1 件",{exact:true}).waitFor();
    }
    console.log("Guild forge, personal stats, all five South Gate visuals, late guest, recall, return and expiry passed.");
    await click(b,"研發");
    await tech(b,"expand").getByText("1/4").waitFor();
    assert.ok(await tech(b,"guardian").isDisabled());
    await tech(b,"crystal_hp").getByText("1/1").waitFor();
    await tech(b,"crystal_regen").getByText("1/1").waitFor();
    await tech(b,"expand").click();
    assert.ok(await guild(b).getByRole("button",{name:"僅會長可研發"}).isDisabled());
    assert.equal(guildDB.rpc("ro_guild_snapshot",bob).guild.roles[1].cast_skill,true);
    await screen(b,"research-member");
    await click(a,"公告");
    await guild(a).getByPlaceholder(/公告內容/).fill("今晚八點集合");
    await click(a,"儲存公告");
    await guild(a).locator(".guild-notice").filter({hasText:"今晚八點集合"}).waitFor();
    await click(b,"公告");
    await guild(b).locator(".guild-notice").filter({hasText:"今晚八點集合"}).waitFor();
    await click(a,"關閉");
    await click(b,"關閉");
    const input=p=>p.locator("#chat-input"), tab=p=>p.locator("#town-guild-chat");
    const line=(p,text)=>p.locator("#chat-log .chat-line.guild").filter({hasText:text});
    await input(a).fill("一般草稿");
    await tab(a).click();
    assert.ok(await guild(a).isHidden());
    assert.equal(await line(a,"公會寶箱").count(),2);
    assert.equal(await a.locator("#chat-channel").textContent(),"公會");
    assert.equal(await input(a).inputValue(),"");
    const note="只有公會可見 <b>今晚出團</b>";
    await input(a).fill(note);
    await input(a).dispatchEvent("compositionstart");
    await a.locator("#chat-form").dispatchEvent("submit");
    await input(a).press("Tab");
    assert.equal(await input(a).inputValue(),note);
    await input(a).dispatchEvent("compositionend");
    await a.locator("#chat-tabs .general").click();
    assert.equal(await input(a).inputValue(),"一般草稿");
    await tab(a).click();
    assert.equal(await input(a).inputValue(),note);
    await input(a).press("Enter");
    await line(a,note).waitFor();
    await b.locator("#town-guild-chat.new").waitFor();
    assert.equal(await line(b,note).count(),0);
    assert.equal(await b.locator("#town-guild[data-unread]").count(),0);
    await tab(b).click();
    await line(b,note).waitFor();
    assert.equal(await b.locator("#town-guild-chat.new").count(),0);
    assert.ok(await guild(b).isHidden());
    await screen(b,"chat");
    await b.locator("#chat-tabs .general").click();
    await input(b).fill("快捷公會回覆");
    await input(b).press("Alt+Enter");
    await line(a,"快捷公會回覆").waitFor();
    assert.equal(await b.locator("#chat-tabs .general.on").count(),1);
    assert.equal(await input(b).inputValue(),"");
    await input(b).fill("$前綴公會回覆");
    await input(b).press("Enter");
    await line(a,"前綴公會回覆").waitFor();
    await tab(b).click();
    assert.equal(await line(b,note).count(),1);
    await b.route("**/rpc/ro_guild_action", route => route.fulfill({status:429,json:{code:"PT429",message:"wait"}}), {times:1});
    await input(b).fill("傳送失敗的公會草稿");
    await input(b).press("Enter");
    await b.locator("#chat-log").getByText("操作太快，請稍候再試。").waitFor();
    assert.equal(await input(b).inputValue(),"傳送失敗的公會草稿");
    await b.locator("#chat-tabs .general").click();
    assert.equal(await input(b).inputValue(),"");
    await tab(b).click();
    assert.equal(await input(b).inputValue(),"傳送失敗的公會草稿");
    await input(b).fill("退會後不可公開的草稿");
    for (const text of [note,"快捷公會回覆","前綴公會回覆"]) assert.ok(!JSON.stringify(town.packets).includes(text));
    const presence=JSON.stringify(town.presence(room));
    for(const actor of [alice,bob]) for(const secret of [actor.id,actor.handle,actor.email,actor.token]) assert.ok(!presence.includes(secret));
    guildDB.fillGuild(alice);
    await input(a).fill("公會最新訊息");
    await input(a).press("Enter");
    await line(a,"公會最新訊息").waitFor();
    await a.locator("#chat-tabs .general").click();
    await tab(a).click();
    assert.equal(await a.locator("#chat-log .chat-line.guild").count(),100);
    assert.match(await a.locator("#chat-log .chat-line.guild").first().textContent(),/line-2$/);
    await a.locator("#town-guild").click();
    await click(a,"成員");
    await person.locator("summary").click();
    await person.getByText("移除",{exact:true}).click();
    await click(a,"確認移除");
    await tab(b).waitFor({state:"detached"});
    assert.equal(await line(b,note).count(),0);
    assert.equal(await input(b).inputValue(),"");
    await b.locator("#chat-tabs .general.on").waitFor();
    // The previous account service still accepts applications by exact name.
    await b.route("**/rpc/ro_guild_directory",route=>route.fulfill({status:404,json:{code:"PGRST202"}}),{times:1});
    await b.locator("#town-guild").click();
    await guild(b).getByText("加入公會",{exact:true}).waitFor();
    await a.locator(".town-player-name .guild-tag").waitFor({state:"detached"});
    assert.equal(await b.locator(".lobby-name.self .guild-tag").count(),0);
    await directory.getByText(/尚未開放公會列表/).waitFor();
    await guild(b).getByPlaceholder("完整公會名稱").fill("星光旅團");
    await click(b,"申請加入");
    const application=requestRow(a,"申請入會");
    await application.getByText(bob.display_name,{exact:true}).waitFor();
    await application.getByText("ID · "+bob.handle,{exact:true}).waitFor();
    assert.equal(await application.locator(".guild-crest").count(),0);
    assert.equal(await respond.count(),0,"a new application has no previous reviewer contacts");
    await requestRow(b,"申請入會").locator(".guild-crest").waitFor();
    assert.equal(await requestRow(b,"申請入會").locator("strong").textContent(),"星光旅團");
    await screen(a,"guild-application");
    await click(b,"撤回");
    await guild(a).getByRole("button",{name:"接受"}).waitFor({state:"detached"});
    const longName="普隆德拉南門冒險者與初心者互助會";
    guildDB.addGuild("月光騎士團",17,750,9);
    guildDB.addGuild(longName,11,150,7);
    guildDB.addGuild("晨曦之翼",14,50,3);
    guildDB.addGuild("新芽",8,0,2);
    await click(b,"重新整理");
    await directory.getByText(longName).waitFor();
    const full=directory.getByRole("group",{name:"南門先鋒隊"});
    await full.getByText(/Lv\.6\s+12 \/ 12 人/).waitFor();
    assert.ok(await full.getByRole("button",{name:"已滿員"}).isDisabled());
    await listing.getByText(/Lv\.6\s+1 \/ 13 人/).waitFor();
    assert.deepEqual(await directory.locator("strong").allTextContents(),["星光旅團","南門先鋒隊","月光騎士團",longName,"晨曦之翼"]);
    await screen(b,"directory-level");
    await b.setViewportSize({width:320,height:640});
    assert.ok(await b.locator("#guild-content").evaluate(n=>n.scrollWidth<=n.clientWidth+1));
    assert.ok(await full.locator("small").evaluate(n=>n.offsetHeight<=Math.ceil(parseFloat(getComputedStyle(n).lineHeight))));
    await screen(b,"directory-narrow");
    await click(b,"下一頁");
    await directory.getByText("新芽").waitFor();
    assert.ok(await directory.getByRole("button",{name:"下一頁"}).isDisabled());
    await click(b,"最新成立");
    await listing.getByRole("button",{name:"申請入會"}).waitFor();
    assert.deepEqual(await directory.locator("strong").allTextContents(),["新芽","晨曦之翼",longName,"月光騎士團","星光旅團"]);
    assert.ok(await directory.getByRole("button",{name:"上一頁"}).isDisabled());
    await b.setViewportSize({width:390,height:740});
    await screen(b,"directory-newest");
    await listing.getByRole("button",{name:"申請入會"}).click();
    await listing.getByRole("button",{name:"已申請"}).waitFor();
    assert.ok(await listing.getByRole("button",{name:"已申請"}).isDisabled());
    assert.equal(await directory.locator("strong").first().textContent(),"新芽");
    await screen(b,"directory-applied");
    await click(a,"接受");
    await guild(b).locator(".guild-heading").getByText("星光旅團",{exact:true}).waitFor();
    await a.locator(".town-player-name .guild-tag").filter({hasText:"星光旅團 [會員]"}).waitFor();
    await click(b,"關閉");
    await tab(b).click();
    assert.equal(await b.locator("#chat-log .guild").count(),0,"rejoining clears all earlier messages");
    assert.equal(await input(b).inputValue(),"");
    await b.locator("#town-guild").click();
    await click(a,"情報");
    const rename = p=>guild(p).getByText("公會改名",{exact:true});
    const newName = guild(a).getByPlaceholder("新公會名稱（2–16 字）");
    const nextRename = p=>guild(p).getByText(/下次可改名時間.*台灣時間/);
    const renameScreen = async name=>{
      assert.ok(await guild(a).evaluate(n=>n.scrollWidth<=n.clientWidth+1));
      if (process.env.GUILD_SCREENSHOTS) await guild(a).screenshot({
        path:process.env.GUILD_SCREENSHOTS+"/guild-rename"+name+".png",animations:"disabled",
      });
    };
    assert.equal(await rename(b).count(),0);
    await rename(a).click();
    await newName.fill(" 星光旅團 ");
    await click(a,"改名");
    await guild(a).getByText("請輸入與目前不同的公會名稱。").waitFor();
    await newName.fill("月光騎士團");
    await click(a,"改名");
    await click(a,"確認改名");
    await guild(a).getByText("這個公會名稱已有人使用。").waitFor();
    await click(a,"取消");
    await rename(a).click();
    await newName.fill("星光遠征隊");
    await guild(a).getByText(/每 5 天可免費改名一次/).waitFor();
    await renameScreen("");
    await click(a,"改名");
    await guild(a).getByText(/星光旅團.*星光遠征隊.*5 天/).waitFor();
    await renameScreen("-confirm");
    await click(a,"確認改名");
    await nextRename(a).waitFor();
    await a.setViewportSize({width:390,height:740});
    await renameScreen("-cooldown-mobile");
    await a.setViewportSize({width:1280,height:900});
    assert.equal(await rename(a).count(),0);
    await guild(b).locator(".guild-heading").getByText("星光遠征隊",{exact:true}).waitFor();
    await a.locator(".town-player-name .guild-tag").filter({hasText:"星光遠征隊 [會員]"}).waitFor();
    await click(a,"成員");
    await person.locator("summary").click();
    await person.getByText("移交會長",{exact:true}).click();
    await click(a,"確認移交");
    await a.locator(".town-player-name .guild-tag").filter({hasText:"星光遠征隊 [會長]"}).waitFor();
    await click(a,"情報");
    await click(a,"退出公會");
    await click(a,"確認退出");
    await b.locator(".town-player-name .guild-tag").waitFor({state:"detached"});
    await click(b,"情報");
    await nextRename(b).waitFor();
    assert.equal(await rename(b).count(),0);
    await guild(b).locator("summary").filter({hasText:"解散公會"}).click();
    await guild(b).getByPlaceholder("輸入完整公會名稱").fill("星光遠征隊");
    await click(b,"解散");
    await click(b,"確認解散");
    await guild(b).getByText("華麗金屬 × 0").waitFor();
    await a.locator(".town-player-name .guild-tag").waitFor({state:"detached"});
    assert.equal(await b.locator(".lobby-name.self .guild-tag").count(),0);
    console.log("Guild creation, town crest, invite, rank change, private chat, revocation, application, rename, transfer and dissolution passed.");
  } catch (error) {
    console.error(error);
    for(const p of [a,b]) {
      console.error(await guild(p).textContent());
      if(process.env.GUILD_SCREENSHOTS) await p.screenshot({path:process.env.GUILD_SCREENSHOTS+(a===p?"/a.png":"/b.png")});
    }
    throw error;
  }
}
