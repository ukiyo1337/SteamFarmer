'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const preview={version:'9.0.0',size:47382528,hash:'c9c8343a69a4d05077879965fa97f30ae5cde34594bd0acf4aa6ef3df6cce4c3'};
const base='somelater/SteamFarmer';
const compare=(a,b)=>a.split('.').map((x,i)=>Number(x)-Number(b.split('.')[i])).find(n=>n)||0;
function select(rows,version,older){
  const list=[];
  for(const r of rows){
    if(r.prerelease||r.draft||!/^v\d+\.\d+\.\d+$/.test(r.tag_name))continue;
    const v=r.tag_name.slice(1), diff=compare(v,version);
    if(Number(v.split('.')[0])!==Number(version.split('.')[0]) || (older?diff>=0:diff<=0))continue;
    const name='SteamFarmer-Setup-'+v+'.msi';
    const a=r.assets?.find(x=>x.name===name);
    const url='https://github.com/'+base+'/releases/download/v'+v+'/'+name;
    if(a?.browser_download_url!==url||!/^sha256:[a-f0-9]{64}$/.test(a.digest)||!(a.size>0&&a.size<250000000))continue;
    list.push({name,url,version:v,hash:a.digest.slice(7),size:a.size});
  }
  return list.sort((a,b)=>compare(b.version,a.version))[0];
}
function releases(home,version,install){
  const state={status:'idle',version:'',percent:0}, folder=path.join(home,'updates');
  let chosen, running=false;
  async function check(older=false){
    if(running)return;
    running=true;chosen=null;state.status='checking';state.rollback=older;
    try{
      const res=await fetch('https://api.github.com/repos/'+base+'/releases?per_page=30',{signal:AbortSignal.timeout(18000)});
      if(!res.ok)throw Error('release');
      const asset=select(await res.json(),version,older);
      if(!asset){state.status=older?'noPrevious':'latest';return;}
      state.version=asset.version;state.status='downloading';state.percent=0;
      fs.mkdirSync(folder,{recursive:true});
      const file=path.join(folder,asset.name);
      const r=await fetch(asset.url,{signal:AbortSignal.timeout(180000)});
      if(!r.ok||!['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(new URL(r.url).hostname))throw Error('host');
      const h=crypto.createHash('sha256');let n=0;
      const fd=fs.openSync(file+'.part','w');
      try{for await(const chunk of r.body){
        n+=chunk.length;if(n>asset.size)throw Error('size');
        h.update(chunk);fs.writeFileSync(fd,chunk);state.percent=Math.floor(n*100/asset.size);
      }}finally{fs.closeSync(fd);}
      if(n!==asset.size||h.digest('hex')!==asset.hash)throw Error('digest');
      fs.renameSync(file+'.part',file);chosen={...asset,file};state.status='ready';
    }catch{state.status='error';}finally{running=false;}
  }
  function local(source){
    if(running||!source||compare(preview.version,version)>=0)return false;
    try{
      if(fs.statSync(source).size!==preview.size)return false;
      const bytes=fs.readFileSync(source);
      if(crypto.createHash('sha256').update(bytes).digest('hex')!==preview.hash)return false;
      fs.mkdirSync(folder,{recursive:true});
      const file=path.join(folder,'SteamFarmer-Setup-9.0.0.msi');
      fs.writeFileSync(file,bytes);
      chosen={...preview,file};Object.assign(state,{status:'ready',version:preview.version,rollback:true,percent:100});return true;
    }catch{return false;}
  }
  return {state,check,local,install(){
    if(state.status!=='ready'||!chosen)return;
    try{
      if(crypto.createHash('sha256').update(fs.readFileSync(chosen.file)).digest('hex')!==chosen.hash)throw Error('integrity');
      install(chosen.file);
    }catch{state.status='error';}
  }};
}
module.exports={select,releases};
