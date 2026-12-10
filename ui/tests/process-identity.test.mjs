import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {processIdentity,processAlive,childPids} from '../server/process-identity.mjs';

test('当前进程有稳定身份',()=>{
  const token=processIdentity(process.pid);
  assert.ok(token);
  assert.equal(processIdentity(process.pid),token);
  assert.equal(processAlive(process.pid),true);
});

test('已退出进程不再存活',async()=>{
  const child=spawn(process.execPath,['-e',''],{stdio:'ignore'});
  await new Promise(resolve=>child.on('close',resolve));
  assert.equal(processIdentity(child.pid),null);
  assert.equal(processAlive(child.pid),false);
});

test('能列出运行中进程的直接子进程',async()=>{
  const token=path.join(os.tmpdir(),`process-identity-${process.pid}-${Date.now()}`);
  fs.writeFileSync(token,'');
  const child=spawn(process.execPath,['-e',`require('fs').writeFileSync(${JSON.stringify(token)},String(process.pid));setTimeout(()=>{},30000)`],{stdio:'ignore'});
  try{
    for(let i=0;i<50;i+=1){
      if(fs.readFileSync(token,'utf8'))break;
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    assert.equal(Number(fs.readFileSync(token,'utf8')),child.pid);
    assert.ok(childPids(process.pid).includes(child.pid));
  }finally{
    child.kill('SIGKILL');
    fs.rmSync(token,{force:true});
  }
});
