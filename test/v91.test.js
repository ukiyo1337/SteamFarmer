'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {releaseInfo}=require('../src/catalog'), {parseItem,createDeals}=require('../src/deals');
const {steamHistory}=require('../src/price-history');
const {release,advice,purchaseRows,priceRows}=require('../ui/metrics');
const {sharedLibrary}=require('../src/friends');
const achievements=require('../src/achievements');
const {inventory,itemQuote}=require('../src/insights');
const {releases}=require('../src/releases');
const id='76561198000000001',appid=10,day=86400000;
function tmp(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sf91-'));
  t.after(()=>{require('../src/store').flush();fs.rmSync(root,{recursive:true,force:true});});
  return root;
}
test('Steam date stays distinct from original release for a reissue',()=>{
  const release={original_release_date:20,steam_release_date:45};
  assert.equal(releaseInfo(release).original,20);
  assert.equal(parseItem({appid,release}).released,45);
});
test('Upcoming dates respect month, quarter, year and embargoed precision',()=>{
  const r={steam_release_date:Date.UTC(2028,5,30)/1000,is_coming_soon:true};
  const format=display=>release(releaseInfo({...r,coming_soon_display:display}),'en-GB','en');
  assert.equal(format('date_quarter'),'Expected · Q2 2028');
  assert.match(format('date_month'),/^Expected · Jun 2028$/);
  assert.equal(format('date_year'),'Expected · 2028');
  assert.equal(format('text_tba'),'Release TBA');
  assert.equal(releaseInfo({...r,is_abridged_release_date:true}).precision,'date_month');
  assert.equal(release({releaseText:'Winter'},'en','en'),'Winter');
});
test('Friend comparisons use the chosen friend and shared games only',async()=>{
  const me='76561198000000002';
  const client={steamID:{getSteamID64:()=>me},myFriends:{[id]:3},async getUserOwnedApps(who){
    assert.equal(who,id);return {apps:[{appid:10},{appid:20}]};
  },_send(header,body,resolve){
    const req=achievements.decode('ProgressRequest',body);
    assert.equal(String(req.steamid),id);assert.deepEqual(req.appids,[10]);
    resolve(achievements.encode('ProgressResponse',{achievement_progress:[{appid,unlocked:5,total:10}]}));
  }};
  const games=await sharedLibrary(client,id,new Map([[10,{}]]),achievements.progress);
  assert.deepEqual(games,[{appid,minutes:0,ach:{done:5,total:10}}]);
  await assert.rejects(sharedLibrary(client,me,new Map()),/friend/);
  client.getUserOwnedApps=async()=>({apps:[]});
  assert.equal(await sharedLibrary(client,id,new Map()),null);
});
test('Generic inventories keep non-card items, quantities and market restrictions',async()=>{
  const result=await inventory(id,['test'],async(url,req)=>{
    assert.ok(url.includes('/730/2?'));assert.equal(req.headers.Cookie,'test');
    return {success:1,total_inventory_count:2,assets:[1,2].map(assetid=>({assetid,classid:'5',instanceid:'0',amount:'1'})),
      descriptions:[{classid:'5',instanceid:'0',market_hash_name:'Paint',name:'Paint',tradable:0,marketable:1}]};
  },730,2);
  assert.equal(result.cards,undefined);assert.equal(result.items[0].qty,2);
  assert.equal(result.items[0].tradable,false);assert.equal(result.items[0].marketable,true);
  await assert.rejects(inventory(id,['test'],async()=>{},'bad',2),/inventory/);
});
test('Item quote accepts USD only and encodes market names',async()=>{
  assert.equal(await itemQuote(730,'A & B',async url=>{
    assert.match(url,/A%20%26%20B/);return {success:true,lowest_price:'$1,005.23'};
  }),100523);
  assert.equal(await itemQuote(730,'X',async()=>({success:true,lowest_price:'CA$8.00'})),null);
});
test('Steam and CSV purchase imports match titles, IDs and multiple languages',()=>{
  const games=[{appid:7,name:'Earth'},{appid:8,name:'Mars'},{appid:9,name:'Sky'}];
  const {rows}=purchaseRows("2026-01-12;7;11.23;USD\n12 лют. 2026\tMars\tПридбання\t120,50₴\nFeb 14, 2026\tSky\tPurchase\t19.99€",games);
  assert.deepEqual(rows.map(x=>[x.appid,x.paid,x.unit,x.purchase]),[[7,1123,'USD','2026-01-12'],[8,12050,'UAH','2026-02-12'],[9,1999,'EUR','2026-02-14']]);
});
test('Refunds, ambiguous names, duplicate purchases and invalid dates do not auto-import',()=>{
  const games=[{appid:1,name:'A'},{appid:2,name:'A'},{appid:3,name:'Z'}];
  const rows=purchaseRows("2026-04-31;3;11;USD\n2025-04-02;A;5;USD\n2026-04-12\tZ\tRefund\t6€\n2026-04-01;1;1;USD\n2026-04-03;1;8;USD",games);
  assert.equal(rows.rows.length,0);
});
test('No-key price chart import rejects mixed currencies and invalid dates',()=>{
  assert.deepEqual(priceRows('2024-03-01;11,22;UAH','UAH'),[[Date.UTC(2024,2,1),1122]]);
  assert.deepEqual(priceRows('2024-03-01;11;UAH\n2024-02-02;2;USD','UAH'),[]);
  assert.deepEqual(priceRows('2024-02-31;11;UAH','UAH'),[]);
});
test('ITAD chart respects game, Steam shop, year and currency',async()=>{
  const now=Date.now(),gid='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',key='test-key';
  const entries=[[61,'UAH',1],[61,'USD',2],[61,'UAH',380],[72,'UAH',4]].map(([shop,currency,age])=>({
    timestamp:new Date(now-day*age).toISOString(),shop:{id:shop},deal:{price:{currency,amountInt:9900}}
  }));
  const result=await steamHistory(10,'UA',key,async(url,opt)=>{
    assert.ok(!url.includes(key));assert.equal(opt.headers['ITAD-API-Key'],key);
    return {ok:true,json:async()=>opt.method==='POST'?{'app/10':gid}:entries};
  },now);
  assert.deepEqual(result,[[now-day,9900]]);
});
test('Imported history persists and never invents a historical badge or overwrites a live quote',async t=>{
  const now=Date.now(),file=path.join(tmp(t),'deals.json');
  const deals=createDeals({now:()=>now,file,log(){},tr:v=>v,fetchImpl:async url=>({ok:true,json:async()=>({
    response:url.includes('GetWishlist')?{items:[{appid}]}:{store_items:[{appid,name:"Earth",best_purchase_option:{final_price_in_cents:500}}]}
  })})});
  await deals.refresh({steamid:id,country:'UA'});
  assert.equal(await deals.chart(appid,'DE',[[now,10]]),null);
  assert.deepEqual(await deals.chart(appid,'UA',[[now,10],[now-day,201]]),[[now-day,201],[now,500]]);
  assert.equal(deals.state().items[0].badge,'');
  assert.equal(deals.state().items[0].imported,2);
  await deals.chart(appid,'UA',[]);assert.deepEqual(deals.points(appid),[[now,500]]);
});
test('Budget and target override an otherwise attractive offer',()=>{
  const g={discount:90,cents:300,reference:300,pinned:true,target:2};
  assert.equal(advice(g,[],100).action,'budget');
  assert.equal(advice(g,[],400).action,'target');
  assert.equal(advice({...g,target:3},[],400).action,'buy');
  assert.equal(advice({...g,soon:true},[],400).action,'data');
});
test('Upgrade and rollback stage a verified MSI and reject a changed file before handoff',async t=>{
  const root=tmp(t),bytes=Buffer.from('installer fixture');
  const digest='sha256:'+crypto.createHash('sha256').update(bytes).digest('hex');
  const rows=['9.0.0','9.2.0'].map(v=>{
    const name='SteamFarmer-Setup-'+v+'.msi';
    return {tag_name:'v'+v,assets:[{name,browser_download_url:'https://github.com/somelater/SteamFarmer/releases/download/v'+v+'/'+name,digest,size:bytes.length}]};
  });
  t.mock.method(global,'fetch',async url=>url.includes('api.github.com')?{ok:true,json:async()=>rows}:{ok:true,url,body:[bytes]});
  let installed='';
  const updater=releases(root,'9.1.0',file=>{installed=file;});
  await updater.check();assert.equal(updater.state.version,'9.2.0');
  updater.install();assert.equal(path.basename(installed),'SteamFarmer-Setup-9.2.0.msi');
  await updater.check(true);assert.equal(updater.state.version,'9.0.0');
  assert.equal(updater.state.status,'ready');
  const previous=path.join(root,'updates','SteamFarmer-Setup-9.0.0.msi');
  fs.writeFileSync(previous,'changed');installed='';updater.install();
  assert.equal(installed,'');assert.equal(updater.state.status,'error');
  assert.equal(updater.local(previous),false);
});
