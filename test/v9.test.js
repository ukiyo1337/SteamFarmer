'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const data=require('../src/insights'),m=require('../ui/metrics'),wish=require('../ui/wishlist'),{select}=require('../src/releases');
const {observe,priceState}=require('../src/price-history');
const day=86400000;
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sf9-test-')),db=data.database(dir);
  t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});
  return db;
}
test('First sync is a baseline, repeated data and first achievements are not counted',t=>{
  const db=fixture(t);
  const game=(minutes,done)=>({appid:1,minutes,ach:done==null?null:{total:100,done}});
  const now=Date.now();
  db.observe('a',[game(560)],now);
  db.observe('a',[game(560,15)],now);
  db.observe('a',[game(575,18)],now+day);
  db.observe('a',[game(575,18)],now+day);
  const r=m.recap(db.get('a','activity'),'');
  assert.deepEqual([r.active,r.minutes,r.ach,r.newGames],[1,15,3,0]);
  assert.equal(db.get('b','activity',null),null);
  assert.equal(db.check(),true);
});
test('Restore validates snapshots and leaves the previous data intact on errors',t=>{
  const db=fixture(t);db.set('a','prefs',{opacity:84});
  const backup=db.export('a');
  for(const invalid of [{prefs:{columns:'oops'}},{prefs:{games:{1:{rating:11}}}},{inventory:{cards:[null]}},{awards:{23:null}},{sessions:[null]}]){
    assert.throws(()=>db.restore('a',invalid));
    assert.deepEqual(db.export('a'),backup);
  }
  db.set('a','awards',{1:[]});db.restore('a',backup);assert.deepEqual(db.export('a'),backup);
});
test('Inventory separates foil and non-foil, counts duplicates, keeps missing prices unknown',()=>{
  const descriptions=['common','foil'].map((name,i)=>({classid:String(i+1),instanceid:'0',name,market_fee_app:'10',
    tags:[{category:'item_class',internal_name:'item_class_2'},{category:'cardborder',internal_name:'cardborder_'+i}]}));
  const cards=data.parseCards([1,1,2].map(i=>({classid:String(i),instanceid:'0',amount:'1'})),descriptions);
  const result=m.inventory({cards,sets:{'10:0':{price:[{key:'common',price:10},{key:'missing',price:null}]}}});
  assert.deepEqual([result.qty,result.duplicates,result.gross,result.known,result.net,result.sets[0].cost],[3,1,20,2,8,null]);
  assert.equal(cards[1].foil,true);
});
test('Incomplete inventories are rejected, genuinely empty inventories are accepted',async()=>{
  const get=obj=>data.inventory('76561198000000001',['test'],async()=>obj);
  await assert.rejects(get({success:1,total_inventory_count:1,assets:[]}),/incomplete/);
  assert.deepEqual((await get({success:1,total_inventory_count:0})).cards,[]);
});
test('Rare needs 30 different days, historical needs an independent source',()=>{
  const h={points:[]};
  for(let i=0;i<29;i++)observe(h,200,i*day,0);
  observe(h,110,28*day+5,45);assert.equal(priceState(h,110).rare,false);
  observe(h,110,29*day,45);
  assert.equal(priceState(h,110).rare,true);
  assert.equal(priceState(h,110).near,false);
  assert.equal(priceState(h,110).badge,'newLocal');
  h.external=100;
  const s=priceState(h,110);
  assert.equal(s.near,true);assert.equal(s.average,194);
  assert.equal(wish.select([{...s,name:'Demo',appid:1,cents:110,discount:45}],{discount:'0',budget:'',filter:'near',tab:'all',sort:'score',query:''}).length,1);
  assert.equal(priceState(h,111).near,false);
});
test('Rolling average drops stale dates without erasing old lows',()=>{
  const h={points:[]};observe(h,50,day,75);observe(h,200,366*day);
  const v=priceState(h,200);assert.deepEqual([v.average,v.low,v.maxDiscount,v.lowAt],[200,50,75,day]);
});
test('Budget prefers favorites and excludes unavailable or upcoming titles',()=>{
  const fav={cents:150,discount:20,pinned:true},a={cents:120,discount:90},b={cents:50};
  assert.deepEqual(m.basket([a,b,fav,{cents:0},{soon:true,cents:1,pinned:true}],200),{cost:200,picks:[fav,b]});
  assert.equal(m.score({cents:null}),null);
});
test('Release selection requires version, origin, digest and stable channel',()=>{
  function entry(v){
    const name='SteamFarmer-Setup-'+v+'.msi';
    return {tag_name:'v'+v,assets:[{name,browser_download_url:'https://github.com/somelater/SteamFarmer/releases/download/v'+v+'/'+name,digest:'sha256:'+'a'.repeat(64),size:5}]};
  }
  const list=['8.2.1','9.0.1','9.1.1','9.1.10','10.0.0'].map(entry);
  const wrong=entry('9.8.0');wrong.assets[0].browser_download_url='https://example.org/x';
  const missing=entry('9.7.0');delete missing.assets[0].digest;
  list.push(wrong,missing,{...entry('9.9.9'),prerelease:true});
  assert.equal(select(list,'9.1.0',false).version,'9.1.10');
  assert.equal(select(list,'9.1.0',true).version,'9.0.1');
  assert.equal(select(list,'9.0.0',true),undefined);
});
test('Guide maps absent hours to unknown, preserves difficulty and skips unknown IDs',()=>{
  assert.deepEqual(data.lookup(10),{story:null,full:null,difficulty:6});
  assert.deepEqual(data.lookup(0),{});
});
