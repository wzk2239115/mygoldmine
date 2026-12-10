import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {nodeAttempts} from './node-retries.mjs';

const specs={
 environment:['environment','env-build'],
 orchestrator:['audit-report.md','audit-report.json','task-artifacts'],
 visual:['visual-rendered','visual/agentic'],
 verify:['verify/agent'],
 'redteam-lab':['redteam/selection.json','redteam/summary.json','redteam/labs'],
 'redteam-agent':['redteam/summary.json','redteam/agent-runs'],
 judge:['judge','redteam/summary.json'],
 learner:['rsi/reward.json','rsi/exploration-feedback.json','rsi/stage-learning-evaluation.json','rsi/learning-retry.json','rsi/stage-feedback','rsi/skillopt','rsi/mining-repairs/agentic']
};
const extensions=new Set(['.md','.json','.png','.jpg','.jpeg','.webp','.svg']);
export function listNodeArtifacts(run,node) {
 if(!Object.hasOwn(specs,node))return [];
 const attempt=nodeAttempts(run.runDir,node).at(-1);
 const roots=[{root:run.runDir,label:'原始运行'}];
 if(attempt?.workspace)roots.unshift({root:attempt.workspace,label:'最近重跑'});
 if(node==='environment')roots.push({root:run.runDir+'.meta',label:'环境元数据',files:['env-phase.json','env-build.json','sandbox.json']});
 const workflowRoot=path.join(run.runDir+'.meta','workflows');
 if(fs.existsSync(workflowRoot))for(const id of fs.readdirSync(workflowRoot))roots.push({root:path.join(workflowRoot,id),label:'原生工作流回执',files:['state.json']});
 const result=[];
 for(const {root,label,files=specs[node]} of roots) {
  if(!fs.existsSync(root))continue;
  const realRoot=fs.realpathSync(root);
  function visit(file,depth=0) {
   if(depth>6 || result.length>=100)return;
   let stat;try{stat=fs.lstatSync(file);}catch{return;}
   if(stat.isSymbolicLink())return;
   const real=fs.realpathSync(file);
   if(!real.startsWith(realRoot+path.sep))return;
   if(stat.isDirectory()) {for(const entry of fs.readdirSync(file).sort())visit(path.join(file,entry),depth+1);return;}
   if(!stat.isFile() || !extensions.has(path.extname(file).toLowerCase()))return;
   const name=path.relative(root,file);
   if(/(?:^|\/)(?:agent|run-meta|finding|scenario|result|judge|summary)\.json$/.test(name) && stat.size>5*1024*1024)return;
   const id=createHash('sha256').update(root+'\0'+name).digest('hex').slice(0,24);
   result.push({id,name,group:label,size:stat.size,updatedAt:stat.mtime.toISOString(),type:/\.(png|jpe?g|webp|svg)$/i.test(name)?'image':'text',file:real,root:realRoot});
  }
  for(const relative of files)visit(path.join(root,relative));
 }
 return result;
}
export function nodeArtifact(run,node,id) {
 return listNodeArtifacts(run,node).find(item=>item.id===id) || null;
}
function descriptorPath(fd) {
 if(process.platform==='linux')return fs.realpathSync('/proc/self/fd/'+fd);
 if(process.platform==='darwin'){
  const helper=fileURLToPath(new URL('../../scripts/platform/fd_path.py',import.meta.url));
  const result=spawnSync('python3',[helper],{stdio:['ignore','pipe','pipe',fd],timeout:5000,maxBuffer:8192});
  if(result.error || result.status!==0 || !result.stdout?.length)throw Error('无法核对已打开文件的真实路径');
  return result.stdout.toString('utf8');
 }
 throw Error('当前系统尚不支持安全读取产物');
}
export function openArtifact(item) {
 const fd=fs.openSync(item.file,fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
 try {
  const actual=descriptorPath(fd);
  if(actual!==item.file || !actual.startsWith(item.root+path.sep) || !fs.fstatSync(fd).isFile())throw Error('产物路径已改变，请刷新后重试');
  return fd;
 }catch(error){fs.closeSync(fd);throw error;}
}
export function artifactText(item) {
 const limit=512*1024;
 const fd=openArtifact(item);
 try {const buffer=Buffer.alloc(Math.min(item.size,limit));const count=fs.readSync(fd,buffer,0,buffer.length,0);return {text:buffer.subarray(0,count).toString('utf8'),truncated:item.size>limit};}
 finally{fs.closeSync(fd);}
}

const readArtifact = promisify(fs.read);
const statArtifact = promisify(fs.fstat);
const closeArtifact = promisify(fs.close);
const receiptFileLimit = 64;
const receiptByteLimit = 32 * 1024 * 1024;

export async function verifyReceiptOutputs(run, node, receipt) {
 const outputs = Array.isArray(receipt.outputs) ? receipt.outputs : null;
 const counts = {matched:0,mismatch:0,unavailable:0,invalid_digest:0,limit:0,read_error:0};
 const results = [];
 if (!outputs?.length) return {total:outputs?.length ?? null,counts,results};

 const allowed = new Map(listNodeArtifacts(run,node).map(item => [item.file,item]));
 const buffer = Buffer.alloc(64 * 1024);
 let budget = receiptByteLimit;
 counts.limit = Math.max(0,outputs.length - receiptFileLimit);

 for (const output of outputs.slice(0,receiptFileLimit)) {
  const item = allowed.get(output?.file);
  const digest = output?.sha256;
  let status = 'unavailable';
  if (item) {
   if (typeof digest !== 'string' || !/^[0-9a-f]{64}$/i.test(digest)) status = 'invalid_digest';
   else {
    let fd;
    try {
     fd = openArtifact(item);
     const before = await statArtifact(fd,{bigint:true});
     if (before.size > BigInt(budget)) status = 'limit';
     else {
      const hash = createHash('sha256');
      let offset = 0;
      const size = Number(before.size);
      while (offset < size) {
       const {bytesRead} = await readArtifact(fd,buffer,0,Math.min(buffer.length,size-offset),offset);
       if (!bytesRead) break;
       budget -= bytesRead;
       offset += bytesRead;
       hash.update(buffer.subarray(0,bytesRead));
      }
      const after = await statArtifact(fd,{bigint:true});
      const unchanged = offset === size && before.size === after.size
        && before.mtimeNs === after.mtimeNs && before.ctimeNs === after.ctimeNs;
      status = unchanged && hash.digest('hex') === digest.toLowerCase() ? 'matched' : 'mismatch';
     }
    } catch {
     status = 'read_error';
    } finally {
     if (fd !== undefined) await closeArtifact(fd);
    }
   }
  }
  const name = item && path.basename(item.name);
  counts[status] += 1;
  results.push({name:name && !/[\u0000-\u001f\u007f]/.test(name) ? name : null,status});
 }
 return {total:outputs.length,counts,results};
}

export function artifactAsset(item,requested) {
 if(!requested || requested.includes('\0') || requested.includes('\\') || path.isAbsolute(requested))return null;
 const file=path.resolve(path.dirname(item.file),requested);
 if(!file.startsWith(item.root+path.sep) || !extensions.has(path.extname(file).toLowerCase()))return null;
 try {
  const stat=fs.lstatSync(file),real=fs.realpathSync(file);
  if(!stat.isFile() || stat.isSymbolicLink() || !real.startsWith(item.root+path.sep))return null;
  return {...item,file:real,name:path.basename(file),size:stat.size,type:/\.(png|jpe?g|webp|svg)$/i.test(file)?'image':'text'};
 }catch{return null;}
}
