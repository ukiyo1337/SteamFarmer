'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { observe, priceState, storeLows } = require('../src/price-history');
const { createDeals, parseItem } = require('../src/deals');
const Wish = require('../ui/wishlist');

test('First sample, repeated quote, new low and tie have different meanings', () => {
  const h = { points: [] };
  const badge = cents => { observe(h,cents,1); return priceState(h,cents).badge; };
  assert.equal(badge(500),'');
  assert.equal(badge(500),'');
  assert.equal(h.points.length,1);
  assert.equal(badge(400),'newLocal');
  assert.equal(badge(600),'');
  assert.equal(badge(400),'local');
  h.manual = 400;
  assert.equal(badge(400),'historical');
  assert.equal(badge(399),'newHistorical');
  assert.equal(badge(399),'newHistorical');
  assert.equal(badge(600),'');
  assert.equal(badge(399),'historical');
  assert.equal(badge(0),'');
  assert.equal(badge(null),'');
  assert.equal(h.low,399);
});
test('Older local record survives chart truncation and is not mistaken for a fresh record', () => {
  const h = { points: [], low: 50, previousLow: true, external: 80 };
  for (let i=0;i<200;i++) observe(h,100+i,i);
  assert.equal(h.low,50);
  assert.equal(h.points.length,120);
  assert.equal(priceState(h,299).badge,'');
  observe(h,50,201);
  assert.equal(priceState(h,50).badge,'historical');
});
test('ITAD filters shop, currency and unknown apps without exposing key in URL', async () => {
  let calls = 0;
  const fetchImpl = async (url,opts) => {
    calls++;
    assert.equal(opts.headers['ITAD-API-Key'],'test-key');
    assert.ok(!url.includes('test-key'));
    if (url.includes('lookup')) {
      assert.deepEqual(JSON.parse(opts.body),['app/7','app/8','app/9']);
      return {ok:true,json:async()=>({'app/7':'a','app/8':'b'})};
    }
    assert.ok(url.includes('country=UA&shops=61'));
    assert.deepEqual(JSON.parse(opts.body),['a','b']);
    const offer = (id,currency,amountInt) => ({shop:{id},price:{currency,amountInt}});
    return {ok:true,json:async()=>[
      {id:'a',lows:[offer(60,'UAH',1),offer(61,'UAH',2500)]},
      {id:'b',lows:[offer(61,'USD',100)]}]};
  };
  assert.deepEqual(await storeLows([7,8,9],'UA','test-key',fetchImpl),{7:2500});
  assert.deepEqual(await storeLows([7],'UA','',fetchImpl),{});
  assert.equal(calls,2);
  await assert.rejects(storeLows([7],'UA','test-key',async()=>({ok:false,status:429})),/429/);
});
test('Wishlist regional prices and targets persist separately while stars follow the game', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(),'wish-')),'deals.json');
  const fetchImpl = async url => ({ok:true,json:async()=>({response:url.includes('GetWishlist') ?
    {items:[{appid:7}]} : {store_items:[{appid:7,name:'Game',best_purchase_option:{final_price_in_cents:'299'}}]}})});
  const make = () => createDeals({file,fetchImpl,log:assert.fail,tr:s=>s});
  const d=make();
  await d.refresh({steamid:'1',country:'UA'});
  d.pin(7);
  assert.equal(d.setReference(7,4,'US'),false);
  assert.equal(d.setReference(7,4,'UA'),true);
  assert.equal(d.setTarget(7,5,'UA'),true);
  assert.equal(d.state().items[0].badge,'newHistorical');
  await d.refresh({steamid:'1',country:'US'});
  assert.equal(d.state().items[0].manual,null);
  assert.equal(d.state().items[0].target,0);
  assert.equal(d.state().items[0].pinned,true);
  await d.refresh({steamid:'1',country:'UA'});
  require('../src/store').flush();
  const saved=make();
  assert.equal(saved.state().items[0].target,5);
  assert.equal(saved.state().items[0].manual,400);
  assert.equal(saved.points(7).length,1);
  assert.equal(saved.setReference(7,0,'UA'),true);
  assert.equal(saved.state().items[0].badge,'');
});
test('Wishlist search, price cap, sorting, favorites and record filters combine', () => {
  const list=[{name:'Project',appid:3,discount:50,cents:199,base:398,badge:'newHistorical',pinned:true,target:1.99},
    {name:'Other',appid:4,discount:70,cents:300,base:1000,badge:'historical'},
    {name:'Soon',appid:5,discount:0,cents:null,soon:true}];
  const pick = f => Wish.select(list,{query:'',budget:'',discount:0,sort:'low',filter:'all',...f}).map(g=>g.appid);
  assert.deepEqual(pick({filter:'historical'}),[3,4]);
  assert.deepEqual(pick({filter:'newHistorical'}),[3]);
  assert.deepEqual(pick({tab:'pinned',query:'PRo',budget:'1.99',discount:50}),[3]);
  assert.deepEqual(pick({budget:'1.98'}),[]);
  assert.deepEqual(pick({filter:'reached'}),[3]);
  assert.deepEqual(pick({query:'4'}),[4]);
  assert.deepEqual(pick({sort:'savings'}),[4,3,5]);
  assert.deepEqual(pick({sort:'high'}),[4,3,5]);
  assert.equal(parseItem({appid:2,type:4,best_purchase_option:{final_price_in_cents:''}}).cents,null);
});
