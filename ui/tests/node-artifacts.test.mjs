import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {listNodeArtifacts,nodeArtifact,artifactText,artifactAsset,verifyReceiptOutputs} from '../server/node-artifacts.mjs';

function fixture(t) {
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'node-artifacts-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const run={runDir:path.join(root,'runs/demo/one')};fs.mkdirSync(run.runDir,{recursive:true});
 return {root,run};
}
test('报告按阶段列出，按清单编号读取，拒绝任意路径',t=>{
 const {run}=fixture(t);
 fs.writeFileSync(path.join(run.runDir,'audit-report.md'),'# report');
 fs.writeFileSync(path.join(run.runDir,'private.json'),'secret');
 const items=listNodeArtifacts(run,'orchestrator');
 assert.equal(items.length,1);assert.equal(items[0].name,'audit-report.md');
 assert.equal(artifactText(nodeArtifact(run,'orchestrator',items[0].id)).text,'# report');
 assert.equal(nodeArtifact(run,'orchestrator','../../private.json'),null);
 assert.equal(listNodeArtifacts(run,'missing').length,0);
});
test('符号链接产物不能读取运行目录外文件',t=>{
 const {root,run}=fixture(t);fs.writeFileSync(path.join(root,'secret'),'secret');
 fs.symlinkSync(path.join(root,'secret'),path.join(run.runDir,'audit-report.json'));
 assert.equal(listNodeArtifacts(run,'orchestrator').length,0);
});
test('长文件限量预览，读取前替换为链接会被拒绝',t=>{
 const {root,run}=fixture(t);const file=path.join(run.runDir,'audit-report.md');
 fs.writeFileSync(file,'a'.repeat(600*1024));
 const item=listNodeArtifacts(run,'orchestrator')[0];
 assert.equal(artifactText(item).truncated,true);assert.equal(artifactText(item).text.length,512*1024);
 fs.writeFileSync(path.join(root,'secret'),'secret');fs.unlinkSync(file);fs.symlinkSync(path.join(root,'secret'),file);
 assert.throws(()=>artifactText(item));
});

test('报告相对资源始终绑定所属批次，拒绝越界和链接',t=>{
 const {root,run}=fixture(t),dir=path.join(run.runDir,'visual-rendered');fs.mkdirSync(dir);
 fs.writeFileSync(path.join(dir,'report-illustrated.md'),'# Report\n![图](scene.svg)');
 fs.writeFileSync(path.join(dir,'scene.svg'),'<svg xmlns="http://www.w3.org/2000/svg"/>');
 fs.writeFileSync(path.join(root,'secret.json'),'secret');
 const item=listNodeArtifacts(run,'visual').find(x=>x.name.endsWith('.md'));
 assert.equal(artifactAsset(item,'scene.svg').type,'image');
 assert.equal(artifactAsset(item,'../../../../secret.json'),null);
 assert.equal(artifactAsset(item,'/etc/passwd'),null);
 fs.symlinkSync(path.join(root,'secret.json'),path.join(dir,'link.json'));
 assert.equal(artifactAsset(item,'link.json'),null);
});

 test('列出产物后父目录被换为外部链接仍拒绝读取',t=>{
 const {root,run}=fixture(t);
 const dir=path.join(run.runDir,'task-artifacts');fs.mkdirSync(dir);
 fs.writeFileSync(path.join(dir,'report.md'),'allowed');
 const item=listNodeArtifacts(run,'orchestrator')[0];
 const outside=path.join(root,'outside');fs.mkdirSync(outside);
 fs.writeFileSync(path.join(outside,'report.md'),'secret');
 fs.rmSync(dir,{recursive:true});fs.symlinkSync(outside,dir);
 assert.throws(()=>artifactText(item),/产物路径已改变/);
 });

test('按已登记的回执重新计算可预览产物的摘要，并拒绝核验清单之外的路径', async (t) => {
 const {root, run} = fixture(t);
 const report = path.join(fs.realpathSync(run.runDir), 'audit-report.md');
 const digest = createHash('sha256').update('original').digest('hex');
 fs.writeFileSync(report,'original');
 fs.writeFileSync(path.join(root,'private.json'),'original');
 const receipt = {outputs: [
  {file:report,sha256:digest},
  {file:report,sha256:'0'.repeat(64)},
  {file:report,sha256:'bad'},
  {file:path.join(root,'private.json'),sha256:digest},
 ]};
 const checked = await verifyReceiptOutputs(run,'orchestrator',receipt);
 assert.deepEqual(checked.results, [
  {name:'audit-report.md',status:'matched'},
  {name:'audit-report.md',status:'mismatch'},
  {name:'audit-report.md',status:'invalid_digest'},
  {name:null,status:'unavailable'},
 ]);
 assert.deepEqual(await verifyReceiptOutputs(run,'orchestrator',{}),{total:null,counts:{matched:0,mismatch:0,unavailable:0,invalid_digest:0,limit:0,read_error:0},results:[]});
 assert.equal((await verifyReceiptOutputs(run,'orchestrator',{outputs:[]})).total,0);
 const limited = await verifyReceiptOutputs(run,'orchestrator',{outputs:Array(66).fill({file:report})});
 assert.equal(limited.results.length,64);
 assert.equal(limited.counts.limit,2);
});
