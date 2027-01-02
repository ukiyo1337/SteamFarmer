'use strict';
const fs=require('node:fs'),path=require('node:path'),{DatabaseSync}=require('node:sqlite');
const {execFileSync}=require('node:child_process');
const day=86400000;
function dateKey(t=Date.now()){
  const d=new Date(t);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
let guide;
function lookup(id){
  if(!guide){
    guide=new Map();
    for(const row of fs.readFileSync(path.join(__dirname,'../reference/guide.tsv'),'utf8').trim().split(/\r?\n/)){
      const [app,story,full,difficulty]=row.split('\t').map(Number);
      guide.set(app,{story:story||null,full:full||null,difficulty:difficulty||null});
    }
  }
  return guide.get(id)||{};
}
function diskSizes(){
  const sizes={};
  if(process.platform!=='win32')return sizes;
  try{
    const val=execFileSync(path.join(process.env.SystemRoot,'System32','reg.exe'),['query','HKCU\\Software\\Valve\\Steam','/v','SteamPath'],{encoding:'utf8',windowsHide:true,timeout:2200,stdio:['ignore','pipe','ignore']});
    const root=val.match(/REG_SZ\s+(.+)/)?.[1].trim();
    if(!root || !/^[a-z]:/i.test(root))return sizes;
    let folders='';
    try{folders=fs.readFileSync(path.join(root,'steamapps','libraryfolders.vdf'),'utf8');}catch{}
    for(const base of new Set([root,...Array.from(folders.matchAll(/"path"\s*"([^"]+)"/g),m=>m[1].replaceAll('\\\\','\\'))])){
      if(!/^[a-z]:/i.test(base))continue;
      const dir=path.join(base,'steamapps');
      try{for(const name of fs.readdirSync(dir)){
        const m=/^appmanifest_(\d+)\.acf$/.exec(name);
        if(!m)continue;
        const n=Number(fs.readFileSync(path.join(dir,name),'utf8').match(/"SizeOnDisk"\s*"(\d+)"/i)?.[1]);
        if(n>0)sizes[m[1]]=n;
      }}catch{}
    }
  }catch{}
  return sizes;
}
function database(dir){
  fs.mkdirSync(dir,{recursive:true});
  const db=new DatabaseSync(path.join(dir,'insights.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS stats(owner TEXT, k TEXT, v TEXT NOT NULL, PRIMARY KEY(owner,k))');
  const read=db.prepare('SELECT v FROM stats WHERE owner=? AND k=?');
  const write=db.prepare('INSERT OR REPLACE INTO stats VALUES(?,?,?)');
  const get=(owner,key,fallback={})=>{const v=read.get(owner,key);return v?JSON.parse(v.v):fallback;};
  const set=(owner,key,v)=>write.run(owner,key,JSON.stringify(v));
  function observe(owner,games,now=Date.now()){
    if(!games.length)return;
    const prior=get(owner,'last'), today=dateKey(now), log=get(owner,'activity',[]), last=log.at(-1);
    const row=last?.date===today?last:{date:today,games:{},newGames:0};
    let changed=false;
    for(const g of games){
      const id=g.appid, old=prior[id];
      if(old&&g.minutes===old.minutes && (!g.ach?.total||old.ach===g.ach.done))continue;
      if(old){
        const m=Math.max(0,g.minutes-old.minutes), a=g.ach?.total&&old.ach!=null?Math.max(0,g.ach.done-old.ach):0;
        if(m||a){
          const entry=row.games[id]||={m:0,a:0};
          entry.m+=m;entry.a+=a;
        }
      } else if(last)row.newGames++;
      prior[id]={minutes:g.minutes,ach:g.ach?.total?g.ach.done:old?.ach??null};
      changed=true;
    }
    if(!changed)return;
    if(row!==last)log.push(row);
    db.exec('BEGIN IMMEDIATE');
    try{set(owner,'activity',log.slice(-400));set(owner,'last',prior);db.exec('COMMIT');}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
  const keys=['activity','last','items','inventory','valuations','prefs','awards','sessions'];
  return {get,set,observe,close:()=>db.close(),check:()=>db.prepare('PRAGMA quick_check').get().quick_check==='ok',
    export(owner){return Object.fromEntries(keys.map(k=>[k,get(owner,k,null)]));},
    restore(owner,data){
      if(!data||typeof data!=='object'||Array.isArray(data))throw Error('format');
      for(const k of keys){
        const v=data[k];if(v==null)continue;
        if(typeof v!=='object'||Array.isArray(v)!==['activity','valuations','sessions'].includes(k))throw Error('format');
      }
      const record=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
      const prefs=data.prefs||{};
      for(const k of ['nav','hidden','off','order','columns']){
        const arr=prefs[k];if(arr!=null&&(!Array.isArray(arr)||arr.some(s=>typeof s!=='string'||s in Object.prototype)))throw Error('list');
      }
      if(prefs.collections!=null&&(!Array.isArray(prefs.collections)||prefs.collections.some(c=>typeof c?.name!=='string')))throw Error('collections');
      if(prefs.games!=null&&(!record(prefs.games)||Object.values(prefs.games).some(g=>!record(g)||
        g.rating!=null&&!(Number.isFinite(g.rating)&&g.rating>=1&&g.rating<=10)||g.paid!=null&&!(Number.isSafeInteger(g.paid)&&g.paid>=0))))throw Error('games');
      if(prefs.opacity!=null&&!Number.isFinite(prefs.opacity))throw Error('opacity');
      if(data.inventory&&(!Array.isArray(data.inventory.cards)||data.inventory.cards.some(c=>!c?.key||!Number.isSafeInteger(c.qty)||c.qty<1)||
          Object.values(data.inventory.sets||{}).some(s=>!Array.isArray(s?.price)||s.price.some(p=>!p?.key))))throw Error('inventory');
      if(Object.values(data.awards||{}).some(a=>!Array.isArray(a)||!a.every(record)))throw Error('awards');
      if(data.sessions?.some(s=>!Number.isFinite(s?.at)||!Number.isFinite(s.end))||
        data.valuations?.some(v=>!Number.isFinite(v?.cents)))throw Error('history');
      if(data.activity?.some(d=>!record(d?.games)||Object.values(d.games).some(g=>!Number.isFinite(g?.m)||!Number.isFinite(g.a))))throw Error('activity');
      if(data.activity?.some(d=>!d?.games||typeof d.date!=='string'))throw Error('activity');
      db.exec('BEGIN IMMEDIATE');
      try{for(const k of keys){if(data[k]!=null)set(owner,k,data[k]);else if(k in data)db.prepare('DELETE FROM stats WHERE owner=? AND k=?').run(owner,k);}db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
    }};
}
async function json(url,extra={}){
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(16000),...extra});
  if(!r.ok)throw Error('HTTP '+r.status);
  return r.json();
}
function parseCards(assets,desc){
  const types=new Map(desc.map(d=>[d.classid+'_'+d.instanceid,d]));
  const cards=new Map();
  for(const a of assets){
    const d=types.get(a.classid+'_'+a.instanceid);
    if(!d)throw Error('incomplete');
    const tag=k=>d.tags?.find(t=>t.category===k)?.internal_name;
    if(tag('item_class')!=='item_class_2')continue;
    const id=Number(d.market_fee_app||tag('Game')?.replace(/^app_/,''));
    if(!id)continue;
    const key=d.market_hash_name||d.name;
    if(!cards.has(key))cards.set(key,{key,appid:id,name:d.name,foil:tag('cardborder')==='cardborder_1',qty:0,price:null});
    cards.get(key).qty+=Number(a.amount)||1;
  }
  return [...cards.values()];
}
function parseItems(assets,descriptions){
  const desc=new Map(descriptions.map(d=>[d.classid+'_'+d.instanceid,d]));
  const rows=new Map();
  for(const a of assets){
    const key=a.classid+'_'+a.instanceid,d=desc.get(key);
    if(!d)throw Error('incomplete');
    if(!rows.has(key))rows.set(key,{key,name:d.market_name||d.name||key,hash:d.market_hash_name||'',type:d.type||'',marketable:!!Number(d.marketable),tradable:!!Number(d.tradable),qty:0});
    rows.get(key).qty+=Number(a.amount)||1;
  }
  return [...rows.values()].sort((a,b)=>b.qty-a.qty||a.name.localeCompare(b.name));
}
async function inventory(id,cookies,get=json,app=753,context=6){
  if(![app,context].every(x=>Number.isSafeInteger(x)&&x>0&&x<=4294967295))throw Error('inventory');
  if(!/^\d{17}$/.test(id)||!cookies?.length)throw Error('Steam');
  const assets=[],desc=[],seen=new Set();
  let start='';
  for(let i=0;i<100;i++){
    const data=await get('https://steamcommunity.com/inventory/'+id+'/'+app+'/'+context+'?l=english&count=2000'+start,{headers:{Cookie:cookies.join('; ')}});
    if(!data.success||(!data.assets&&data.total_inventory_count!==0))throw Error('incomplete');
    for(const a of data.assets||[]){if(seen.has(a.assetid))throw Error('overlap');seen.add(a.assetid);assets.push(a);}
    desc.push(...data.descriptions||[]);
    if(!data.more_items){
      if(assets.length!==Number(data.total_inventory_count))throw Error('incomplete');
      const result={at:Date.now(),app,context,items:parseItems(assets,desc)};
      if(app===753&&context===6)Object.assign(result,{cards:parseCards(assets,desc),sets:{}});
      return result;
    }
    if(!/^\d+$/.test(data.last_assetid))throw Error('cursor');
    start='&start_assetid='+data.last_assetid;
    await new Promise(r=>setTimeout(r,1300));
  }
  throw Error('limit');
}
async function itemQuote(app,hash,get=json){
  const value=await get('https://steamcommunity.com/market/priceoverview/?currency=1&appid='+app+'&market_hash_name='+encodeURIComponent(hash));
  const m=/^(?:US)?\$([\d,]+)(?:\.(\d{1,2}))?$/.exec(value?.lowest_price||'');
  if(!value?.success||!m)return null;
  return Math.round(Number(m[1].replaceAll(',','')+'.'+(m[2]||'0'))*100)||null;
}
async function cardSet(id,foil){
  const response=await json('https://steamcommunity.com/market/search/render/?norender=1&count=100&appid=753&category_753_Game%5B%5D=tag_app_'+id+'&category_753_item_class%5B%5D=tag_item_class_2&category_753_cardborder%5B%5D=tag_cardborder_'+Number(foil));
  if(!response.success||!response.results?.length||response.results.length<response.total_count)throw Error('incomplete');
  return response.results.map(r=>({key:r.hash_name||r.asset_description?.market_hash_name,name:r.name,
    price:r.sell_price>0&&/^(US)?\$\s*\d/.test(r.sell_price_text)?r.sell_price:null})).filter(c=>c.key);
}
async function details(id,cc){
  const [store,reviews]=await Promise.allSettled([
    json('https://store.steampowered.com/api/appdetails?appids='+id+'&cc='+cc+'&l=english'),
    json('https://store.steampowered.com/appreviews/'+id+'?json=1&language=all&purchase_type=all&num_per_page=0')
  ]);
  const data=store.value?.[id]?.data, r=reviews.value?.query_summary;
  if(!data&&!r)throw Error('unavailable');
  return {at:Date.now(),genre:data?.genres?.[0]?.description,coop:data?.categories?.some(c=>[9,38,39,49].includes(c.id)),
    critic:data?.metacritic?.score,review:r?.total_reviews?Math.round(100*r.total_positive/r.total_reviews):undefined};
}
async function regions(id){
  const all={};
  for(const cc of ['UA','US','DE','PL','GB']){
    try{
      const p=(await json('https://store.steampowered.com/api/appdetails?appids='+id+'&cc='+cc+'&filters=price_overview'))?.[id]?.data?.price_overview;
      if(p)all[cc]=p.final_formatted||p.final/100+' '+p.currency;
    }catch(e){if(e.message.includes('429'))break;}
    await new Promise(r=>setTimeout(r,450));
  }
  return all;
}
async function rarity(id){
  const r=await json('https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v2/?gameid='+id);
  return Object.fromEntries((r.achievementpercentages?.achievements||[]).map(x=>[x.name,Number(x.percent)]));
}
module.exports={dateKey,database,lookup,diskSizes,parseCards,parseItems,itemQuote,inventory,cardSet,details,regions,rarity};
