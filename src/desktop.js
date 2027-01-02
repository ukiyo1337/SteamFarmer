'use strict';
const fs=require('fs'), path=require('path'), cp=require('child_process');
const {createService}=require('./service'),{createTelegram}=require('./telegram'),{createAccounts}=require('./accounts'),{createAutopilot}=require('./autopilot');
const data=require('./insights'), {releases}=require('./releases'), store=require('./store'),i18n=require('../ui/i18n');
const root=process.env.SF_HOME, version=require('../package.json').version;
if(!root)throw Error('Start SteamFarmer.exe');
const db=data.database(root), accounts=createAccounts(root), disk=data.diskSizes();
const pending=new Map();
let next=0, service, stopping=false, last='', look='', entered=0, busy=false, startup=process.env.SF_AUTO==='1';
const send=(route,obj)=>process.stdout.write(route+'\t'+JSON.stringify(obj)+'\n');
const native=(name,arg=null)=>send('sys',[0,name,arg]);
function call(name,arg=null){
  const id=++next;send('sys',[id,name,arg]);return new Promise(resolve=>pending.set(id,resolve));
}
const tr=(s,...args)=>i18n.t(service?.settings.lang,s,...args);
const host=path.resolve(__dirname,'../SteamFarmer.exe');
function vaultAction(mode,text){
  const result=cp.execFileSync(host,['--'+mode],{input:text+'\n',windowsHide:true,timeout:8000,encoding:'utf8'});
  if(!result.trim())throw Error('vault');return result.trim();
}
const vault={available:()=>fs.existsSync(host),encrypt:s=>vaultAction('protect',Buffer.from(s).toString('base64')),
  decrypt:s=>Buffer.from(vaultAction('unprotect',s),'base64').toString()};
const telegram=createTelegram({file:path.join(root,'telegram.json'),vault,log:()=>service?.log('Telegram')});
const updater=releases(root,version,file=>native('install',file));
function notify(body,desktop=true){
  if(desktop)native('notice',body);
  telegram.send(body);
}
async function power(){
  const active=service, mode=active.settings.afterFarm;
  if(mode==='none')return;
  await active.action('settings',{afterFarm:'none'});
  if(!await call('power',mode==='sleep'?'Sleep now?':'Shut down Windows now?')||service!==active||active.farming()||stopping)return;
  store.flush();
  const system=path.join(process.env.SystemRoot,'System32');
  if(mode==='shutdown')cp.execFile(path.join(system,'shutdown.exe'),['/s','/t','0'],{windowsHide:true},()=>{});
  if(mode==='sleep')cp.execFile(path.join(system,'WindowsPowerShell/v1.0/powershell.exe'),['-NoProfile','-Command',"Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend',$false,$false)"],{windowsHide:true},()=>{});
}
const pilot=createAutopilot({accounts,service:()=>service,switchTo:async id=>{await switchTo(id);native('reload');},finished:farmed=>{if(farmed)void power();}});
function start(){
  service=createService({dir:accounts.dir(),locale:process.env.SF_LANG||'en',vault});
  service.on('notify',notify);service.on('cardsDone',()=>pilot.cardsDone());service.on('nothingLeft',()=>pilot.nothingLeft());service.on('timerDone',()=>pilot.timerDone());
  entered=Date.now();last='';look='';
}
async function switchTo(id){
  if(busy||accounts.current===id||!accounts.list().some(a=>a.id===id))return;
  busy=true;
  try{
    const {theme,lang,scale,accent,accentColor,compact,iconMenu,closeToTray,autoUpdate}=service.settings;
    accounts.select(id);service.stop();start();
    await service.action('settings',{theme,lang,scale,accent,accentColor,compact,iconMenu,closeToTray,autoUpdate});
  }finally{busy=false;}
}
function quit(){
  if(stopping)return;stopping=true;pilot.reset();service.stop();store.flush();db.close();process.exit(0);
}
const owner=()=>accounts.current+'@'+(service.owner()||'guest');
let stamp='', lastObservation=0, running=null;
const validId=id=>Number.isSafeInteger(id)&&id>0&&id<=4294967295;
const result=(ok,text='')=>({ok,text});
async function save(name,content){
  const file=await call('choose',name);if(!file)return result(false);
  fs.writeFileSync(file,content);return result(true,tr('Файл сохранён'));
}
let prefOwner,opacity;
function gui(){
  if(prefOwner!==owner()){prefOwner=owner();opacity=db.get(prefOwner,'prefs').opacity||100;}
  const s=service.settings;
  const next=[s.closeToTray,s.scale,s.startHidden,s.mini,s.keepAwake&&service.farming(),s.lang,opacity];
  if(JSON.stringify(next)!==look){look=JSON.stringify(next);native('look',next);}
}
function pulse(){
  if(busy||stopping)return;
  gui();
  const p=service.pulse()+JSON.stringify(updater.state)+accounts.current+owner();
  if(last!==p){last=p;send('main',{changed:true});send('mini',{changed:true});}
}
function backup(){
  return {...service.backup(),insights:db.export(owner()),wishlist:service.wishBackup(),statistics:structuredClone(service.state().stats)};
}
async function handle(name,b={},seq){
  const active=service, user=owner(), id=b?.appid;
  if(name==='state'&&busy)return null;
  if(name==='mini')return service.miniState();
  if(name==='quit'){native('quit');return;}
  if(name==='show'||name==='full'){native(name);return;}
  if(name==='testNotification')return call('notice',tr('Проверка уведомлений'));
  if(name==='deals')return service.deals();
  if(name==='chart'&&validId(id))return service.chart(b);
  if(name==='pricePoints')return service.pricePoints(id);
  if(name==='dealPrice')return service.dealPrice(b);
  if(name==='priceKey')return typeof b.key==='string'&&service.setPriceKey(b.key);
  if(name==='market')return service.market();
  if(name==='friends')return service.friends();
  if(name==='compareFriend'){
    const result=await active.compareFriend(b.id,!!b.awards);
    return active===service&&user===owner()?result:null;
  }
  if(name==='storeHistory')return native('external','https://store.steampowered.com/account/history/');
  if(name==='items'){
    const inv=await active.inventory(b.app,b.context);
    if(active!==service||user!==owner())return null;
    return inv;
  }
  if(name==='quoteItem'&&validId(b.app)&&typeof b.hash==='string'&&b.hash.length<=512&&b.hash){
    return data.itemQuote(b.app,b.hash);
  }
  if(name==='redeem')return service.redeem(b.key);
  if(name==='achList')return service.achList(id);
  if(name==='achStart')return service.achStart(b);
  if(name==='exportCsv')return save('steam-farmer.csv',service.csv());
  if(name==='exportLibrary')return save('steam-library.csv',service.libraryCsv());
  if(name==='exportBackup')return save('SteamFarmer-backup.json',JSON.stringify(backup()));
  if(name==='importBackup'){
    const file=await call('open');
    if(!file||active!==service||user!==owner())return result(false);
    if(fs.statSync(file).size>50000000)return result(false,'50 MB');
    const values=JSON.parse(fs.readFileSync(file,'utf8'));
    const old=backup();
    fs.writeFileSync(path.join(accounts.dir(),'before-import.json'),JSON.stringify(old));
    if(!await service.restore(values))return result(false,tr('Это не резервная копия SteamFarmer'));
    try{
      if(values.insights)db.restore(user,values.insights);
      if(values.wishlist)service.wishRestore(values.wishlist);
      if(values.statistics)service.restoreStats(values.statistics);
    }catch{await active.restore(old);db.restore(user,old.insights);service.wishRestore(old.wishlist);return result(false,'Invalid backup');}
    prefOwner=null;native('reload');return result(true,tr('Настройки восстановлены'));
  }
  if(name==='saveImage'||name==='copyImage'){
    if(typeof b.image!=='string'||!b.image.startsWith('data:image/png;base64,')||b.image.length>14000000)return result(false);
    const base=b.image.slice(22);
    if(name==='copyImage')return result(await call('clipboard',base),tr('Картинка скопирована'));
    return save(b.wrapped?'SteamFarmer-Wrapped.png':'steam-library.png',Buffer.from(base,'base64'));
  }
  if(name==='telegramConnect'){
    const res=await telegram.connect(b.token,tr('SteamFarmer подключён. Сюда будут приходить уведомления.'));
    return result(res.ok,tr(res.ok?'Telegram подключён':res.error==='nochat'?'Напишите боту любое сообщение и нажмите «Подключить» ещё раз':'Ключ бота не подошёл'));
  }
  if(name==='telegramTest'){
    telegram.send(tr('Проверка: уведомления работают.'));const ok=await telegram.flush();
    return result(ok,tr(ok?'Сообщение отправлено':'Не удалось отправить сообщение'));
  }
  if(name==='telegramOff')telegram.disconnect();
  if(name==='autostart')startup=!!await call('startup',b.on===true);
  if(name==='updateCheck')void updater.check();
  if(name==='rollback')void updater.check(true);
  if(name==='localRollback'){
    const source=await call('previous');
    return source?updater.local(source):null;
  }
  if(name==='updateInstall'&&updater.state.status==='ready'){
    fs.writeFileSync(path.join(accounts.dir(),'before-update.json'),JSON.stringify(backup()));
    updater.install();
  }
  if(name==='report'){
    const info='SteamFarmer '+version+' / '+process.platform+' '+process.arch+' / SQLite '+(db.check()?'OK':'ERROR')+' / '+service.state().status;
    if(b.send)native('external','https://github.com/somelater/SteamFarmer/issues/new?body='+encodeURIComponent(info));
    return info+" / "+await call("memory");
  }
  if(['openPriceHistory','openStore','launch'].includes(name)){
    if(validId(id))native('external',name==='openPriceHistory'?'https://steamdb.info/app/'+id+'/#pricehistory':name==='launch'?'steam://run/'+id:'https://store.steampowered.com/app/'+id);
    return;
  }
  if(name==='prefs'){
    if(!b||typeof b!=='object'||JSON.stringify(b).length>500000)return false;
    db.set(user,'prefs',b);prefOwner=null;gui();return true;
  }
  if(name==='activity91')return {activity:db.get(user,'activity',[]),sessions:db.get(user,'sessions',[])};
  if(name==='insights'){
    return {prefs:db.get(user,'prefs'),items:db.get(user,'items'),activity:db.get(user,'activity',[]),
      awards:db.get(user,'awards'),inventory:db.get(user,'inventory',null),valuations:db.get(user,'valuations',[]),
      sessions:db.get(user,'sessions',[]),owner:accounts.current};
  }
  if(name==='inventory'){
    const inv=await active.inventory();
    if(user!==owner())return null;
    const prior=db.get(user,'inventory');
    delete inv.items;inv.sets=prior.sets||{};db.set(user,'inventory',inv);return inv;
  }
  if(validId(id)){
    if(name==='comparePrices')return data.regions(id);
    if(name==='detail'){
      const info=await data.details(id,service.deals().country||'US');
      const items=db.get(user,'items');items[id]={...items[id],...info};db.set(user,'items',items);return items[id];
    }
    if(name==='cardSet'){
      const key=id+':'+Number(!!b.foil);
      const price=await data.cardSet(id,!!b.foil);
      const inv=db.get(user,'inventory');
      if(!inv.cards||user!==owner())return null;
      (inv.sets||={})[key]={at:Date.now(),price};
      db.set(user,'inventory',inv);
      const all=Object.values(inv.sets).flatMap(s=>s.price);
      const byKey=new Map(all.map(p=>[p.key,p.price]));
      const known=inv.cards.filter(c=>byKey.get(c.key)>0);
      const cents=known.reduce((v,c)=>v+byKey.get(c.key)*c.qty,0);
      if(known.length)db.set(user,'valuations',[...db.get(user,'valuations',[]),{at:Date.now(),cents,known:known.length,total:inv.cards.length}].slice(-365));
      return inv;
    }
    if(name==='awards'){
      const info=await active.achList(id);
      if(!info.ok||user!==owner())return null;
      const rates=await data.rarity(id).catch(()=>({}));
      const awards=db.get(user,'awards');
      awards[id]=info.list.map(a=>({name:a.name,done:a.unlocked,date:a.time,blocked:a.archived||a.protected,rate:rates[a.id]??null}));
      db.set(user,'awards',awards);return awards[id];
    }
  }
  if(['mode','logout','accountAdd','accountSwitch','accountQueue'].includes(name))pilot.reset();
  if(name==='accountSwitch')await switchTo(b.id);
  if(name==='accountAdd'){const added=accounts.add();if(added)await switchTo(added);}
  if(name==='accountRemove')accounts.remove(b.id);
  if(name==='accountQueue')accounts.setQueue(b.on===true);
  const current=service;
  const state=await current.action(name,b||{},seq);
  if(current!==service)return null;
  if(state.profile.name)accounts.remember(state.profile.name,state.profile.avatar);
  const who=owner();
  const ids=state.playing.slice().sort().join(',');
  if(running && (state.status!=='online'||running.ids!==ids||running.who!==who))running=null;
  if(ids && state.status==='online'){
    const t=Date.now(), history=db.get(who,'sessions',[]);
    if(!running){ running={ids,who,at:t};history.push({at:t,ids,end:t}); }
    const row=history.at(-1);
    if(row?.at===running.at && (row.at===t || t-row.end>=30000)){row.end=t;db.set(who,'sessions',history.slice(-2000));}
  }
  if(state.status==='online'&&(Date.now()-lastObservation>60000||stamp!==who)){
    const games=current.snapshot();
    if(games.length){db.observe(who,games);lastObservation=Date.now();stamp=who;}
  }
  for(const game of state.feed.full||state.feed.changed||[])Object.assign(game,data.lookup(game.appid),{bytes:disk[game.appid]});
  gui();
  return {...state,profileKey:who,insightRevision:current.extraRevision()+":"+lastObservation,accountList:accounts.list(),accountQueue:accounts.queue,telegram:telegram.state(),canPower:true,autostart:startup,update:updater.state,appVersion:version};
}
start();
const rl=require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity});
rl.on('line',async line=>{
  const pos=line.indexOf('\t'), route=line.slice(0,pos), msg=line.slice(pos+1);
  let id;
  try{
    if(route==='native'){const [key,value]=JSON.parse(msg);pending.get(key)?.(value);pending.delete(key);return;}
    if(route==='command'){
      if(msg==='quit')quit();
      else if(msg==='mini'||msg==='miniOff')await handle('settings',{mini:msg==='mini'&&!service.settings.mini});
      else if(['cards','idle','off'].includes(msg))await handle('mode',{mode:msg});
      pulse();return;
    }
    if(!['main','mini'].includes(route))return;
    const req=JSON.parse(msg);id=req.id;
    if(!Number.isInteger(id)||typeof req.name!=='string')return;
    if(route==='mini'&&!['show','mini','settings','mode'].includes(req.name))return;
    const value=await handle(req.name,req.body||{},req.seq);
    send(route,{id,value:value??null});
  }catch(e){if(id)send(route,{id,error:/^HTTP \d{3}$/.test(e.message)?e.message:'Unavailable'});}
});
rl.on('close',quit);setInterval(pulse,1200);
if(process.env.SF_TEST!=='1'&&service.settings.autoUpdate)void updater.check();
setInterval(()=>{if(process.env.SF_TEST!=='1'&&service.settings.autoUpdate&&updater.state.status!=='ready')void updater.check();},21600000);
