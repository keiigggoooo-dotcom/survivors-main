import test from "node:test";
import assert from "node:assert/strict";
import {readPartyInvitation,partyInvitationURL,consumePartyInvitation} from "../ro-survivors-frontend-2026-12-02/standalone-party-invite.js";

test("invites point at the game and contain only a room identifier",()=>{
  const link=partyInvitationURL("https://irons163.github.io/ro-survivors-github-page/?token=private#old", "ABC234");
  assert.equal(link,"https://irons163.github.io/ro-survivors-github-page/#party=ABC234");
  assert.equal(readPartyInvitation(link),"ABC234");
  for(const address of ["javascript:alert(1)","http://other.example/","https://user:pass@example.com/"])assert.throws(()=>partyInvitationURL(address,"ABC234"));
  for(const hash of ["#party=<script>","#party=ABC","#server=https://evil.example"])assert.equal(readPartyInvitation("https://example.com/"+hash),null);
});

test("accepting an invitation consumes it without disturbing other fragment state",()=>{
  const location={href:"https://example.com/game/#party=ABC234&view=town"};let replaced;
  assert.equal(consumePartyInvitation(location,{state:{page:1},replaceState:(...args)=>replaced=args}),"ABC234");
  assert.deepEqual(replaced,[{page:1},"","https://example.com/game/#view=town"]);
});
