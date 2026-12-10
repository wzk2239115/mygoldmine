import fs from 'node:fs';
import {spawnSync} from 'node:child_process';

let hasProc=null;
function onLinux(){
  if(hasProc===null)hasProc=fs.existsSync('/proc/self/stat');
  return hasProc;
}

function run(cmd,args){
  const result=spawnSync(cmd,args,{encoding:'utf8',timeout:5000});
  if(result.error||result.status!==0)return '';
  return result.stdout;
}

// 进程启动时刻是稳定的身份：同一 pid 被复用时值会变化。
// Linux 读 /proc，其他系统（含 macOS）用 ps 的 lstart。
export function processIdentity(pid){
  if(!Number.isInteger(pid)||pid<2)return null;
  if(onLinux()){
    try{
      const fields=fs.readFileSync(`/proc/${pid}/stat`,'utf8').split(') ')[1].split(' ');
      return fields[0]==='Z'?null:(fields[19]||null);
    }catch{return null;}
  }
  const line=run('ps',['-o','stat=','-o','lstart=','-p',String(pid)]).trim();
  if(!line)return null;
  const match=line.match(/^(\S+)\s+(.+)$/);
  if(!match||match[1].startsWith('Z'))return null;
  return match[2].trim().replace(/\s+/g,' ') || null;
}

export function processAlive(pid){
  return processIdentity(pid)!==null;
}

export function childPids(pid){
  if(!Number.isInteger(pid)||pid<2)return [];
  if(onLinux()){
    try{
      return fs.readFileSync(`/proc/${pid}/task/${pid}/children`,'utf8').trim().split(/\s+/).filter(Boolean).map(Number);
    }catch{return [];}
  }
  return run('pgrep',['-P',String(pid)]).trim().split(/\s+/).filter(Boolean).map(Number);
}
