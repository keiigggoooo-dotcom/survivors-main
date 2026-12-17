import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('local room preview grants no arbitrary remote WebSocket origin or credential-bearing URL',()=>{
  const cwd=fileURLToPath(new URL('../',import.meta.url));
  for(const value of ['wss://untrusted.invalid:8899/town-rooms/v1','ws://localhost.untrusted.invalid:8899/','ws://user:password@127.0.0.1:8899/','ws://127.0.0.1/','https://127.0.0.1:8899/']){
    const result=spawnSync('python3',['serve_local.py','--no-browser','--port','0','--rooms-url',value],{cwd,encoding:'utf8',timeout:2000});
    assert.equal(result.status,2,value);assert.match(result.stderr,/loopback/);
  }
});
