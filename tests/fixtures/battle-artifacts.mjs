// Replace only the account service in isolated browser tests. Proof redemption,
// the socket, the battle engine and both avatar painters are the shipped code.
import {randomUUID} from "node:crypto";
import {readFileSync} from "node:fs";
const source=readFileSync(new URL("../../ro-survivors-frontend-2026-12-02/standalone-guilds.js",import.meta.url),"utf8");
export function battleAccounts(){
  const seat=randomUUID(), battle_key=randomUUID(), passes=new Set();
  const account={
    item:undefined,
    redeem(token){return passes.delete(token)?{seat,battle_key}:null;},
    rentals(keys){return account.item&&keys.includes(battle_key)?{[battle_key]:{item:account.item,ms:60000}}:{};},
    async borrower(page){
      await page.exposeFunction("testBattleTicket",()=>{
        const ticket=randomUUID();passes.add(ticket);return ticket;
      });
      await page.route("**/standalone-guilds.js",route=>route.fulfill({contentType:"text/javascript",
        body:source.replace("export function requestBattlePass(){return guildService?.battlePass();}",`
          export async function requestBattlePass(){
            guildArtifactRules=await import("./standalone-guild-artifacts.js");
            return window.testBattleTicket();
          }`)}));
    },
  };
  return account;
}
