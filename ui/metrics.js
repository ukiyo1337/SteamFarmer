'use strict';
(function(root){
 const sum=(arr,fn)=>arr.reduce((n,g)=>n+(Number(fn(g))||0),0);
 function groups(items,value,unit){
   const result=new Map();
   for(const g of items)if(Number.isFinite(value(g))&&unit(g))result.set(unit(g),(result.get(unit(g))||0)+value(g));
   return [...result].map(([k,n])=>Number(n.toFixed(2)).toLocaleString()+' '+k).join(' · ')||'—';
 }
 function score(g){
   if(!(g.cents>0))return null;
   const base=g.lowest||g.reference||g.low;
   const discount=Math.max(0,Math.min(100,g.discount||0));
   const proximity=base&&g.days>1||g.reference?Math.min(1,base/g.cents):null;
   if(proximity==null)return Math.round(discount*.8);
   return Math.min(100,Math.round(discount*.45+proximity*45+(g.rare?10:0)));
 }
 function basket(list,limit){
   const ranked=list.filter(g=>!g.soon&&g.cents>0&&g.cents<=limit).sort((a,b)=>
     Number(!!b.pinned)-Number(!!a.pinned)||score(b)-score(a)||a.cents-b.cents);
   let cost=0;const picks=[];
   for(const g of ranked)if(cost+g.cents<=limit){cost+=g.cents;picks.push(g);}
   return {cost,picks};
 }
 function inventory(inv){
   const prices=new Map(),owned=new Map(),sets=[];
   for(const c of inv.cards)owned.set(c.key,c.qty);
   for(const [id,s] of Object.entries(inv.sets||{})){
     for(const entry of s.price)prices.set(entry.key,entry.price);
     const missing=s.price.filter(c=>!owned.has(c.key));
     sets.push({id,missing,at:s.at,cost:missing.every(c=>c.price>0)?sum(missing,c=>c.price):null});
   }
   const cards=inv.cards.map(c=>({...c,price:prices.get(c.key)||null}));
   return {cards,sets,qty:sum(cards,c=>c.qty),duplicates:sum(cards,c=>Math.max(0,c.qty-1)),
     gross:sum(cards,c=>c.qty*c.price),known:sum(cards,c=>c.price?c.qty:0),
     net:sum(cards,c=>Math.max(0,c.qty-1)*Math.max(0,Math.min(c.price-2,Math.floor(c.price/1.15))))};
 }
 function recap(days,after){
   const rows=days.filter(d=>d.date>=after);
   const totals={};let minutes=0,ach=0,active=0;
   for(const d of rows){
     const games=Object.entries(d.games);
     if(games.some(([,g])=>g.m>0))active++;
     for(const [id,g] of games){
       totals[id]=(totals[id]||0)+g.m;minutes+=g.m;ach+=g.a;
     }
   }
   return {rows,active,minutes,ach,newGames:sum(rows,d=>d.newGames),top:Object.entries(totals).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1])};
 }
 function release(g,locale,lang){
   const t=(a,b,c)=>lang==='ru'?b:lang==='uk'?c:a;
   const d=new Date(g.released*1000),precision=g.precision;
   if(!g.released||!Number.isFinite(+d)||precision==='unknown')return g.releaseText||t('Release TBA',"Дата выхода не объявлена","Дату виходу не оголошено");
   const year=d.getUTCFullYear(),q=Math.floor(d.getUTCMonth()/3)+1;
   const date=precision==='date_year'?String(year):precision==='date_quarter'?t('Q'+q,q+" кв.",q+" кв.")+' '+year:
     d.toLocaleDateString(locale,{timeZone:'UTC',year:'numeric',month:'short',day:precision==='date_month'?undefined:'numeric'});
   return (g.soon?t('Expected',"Ожидается","Очікується"):t('Released',"Вышла","Вийшла"))+' · '+date;
 }
 function dateISO(value){
   const raw=String(value||'').trim().toLowerCase().replace(/\u00a0/g,' ');
   let iso=raw;
   const digits=raw.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
   if(digits)iso=digits[3]+'-'+digits[2].padStart(2,'0')+'-'+digits[1].padStart(2,'0');
   const words=raw.match(/^(\d{1,2})\s+([^\d\s.,]+)\.?,?\s+(\d{4})/u)||raw.match(/^([^\d\s.,]+)\.?\s+(\d{1,2}),?\s+(\d{4})/u);
   if(words){
     const month=Number(words[1])?words[2]:words[1],d=Number(words[1])?words[1]:words[2];
     const index=["jan янв січ","feb фев лют","mar мар бер","apr апр кві","may май мая тра","jun июн чер","jul июл лип","aug авг сер","sep сен вер","oct окт жов","nov ноя лис","dec дек гру"].findIndex(names=>names.split(' ').includes(month.slice(0,3)));
     if(index<0)return null;
     iso=words[3]+'-'+String(index+1).padStart(2,'0')+'-'+d.padStart(2,'0');
   }
   const stamp=Date.parse(iso+'T00:00:00Z');
   return /^\d{4}-\d{2}-\d{2}$/.test(iso)&&stamp>0&&stamp<=Date.now()+86400000&&new Date(stamp).toISOString().slice(0,10)===iso?iso:null;
 }
 function priceRows(input,unit){
   const rows=new Map();
   for(const line of input.trim().split(/\r?\n/)){
     if(!line.trim())continue;
     const fields=line.split(/[;\t]/).map(s=>s.trim()),[day,price,currency]=fields;
     const d=dateISO(day),cents=Math.round(Number(price?.replace(',','.'))*100);
     if(fields.length!==3||!d||currency.toUpperCase()!==unit||!Number.isSafeInteger(cents)||cents<=0||Date.parse(d)>Date.now())return [];
     rows.set(Date.parse(d),cents);
   }
   return rows.size<=2000?[...rows].sort((a,b)=>a[0]-b[0]):[];
 }
 function advice(g,points,budget){
   const values=points.filter(([at,p])=>at>=Date.now()-365*86400000&&p>0).map(p=>p[1]).sort((a,b)=>a-b);
   const mid=Math.floor(values.length/2);
   const median=values.length>=3?Math.round((values[mid]+values[Math.floor((values.length-1)/2)])/2):null;
   const target=Math.round(g.target*100)||0;
   const ref=g.lowest||g.reference||(values.length>=3?values[0]:null);
   const quality=(score(g)||0)+(g.pinned?8:0)+(median&&g.cents<median*.8?7:0);
   if(!g.cents||g.soon)return {action:'data',median};
   if(budget&&g.cents>budget)return {action:'budget',gap:g.cents-budget,median};
   if(target&&g.cents>target)return {action:'target',gap:g.cents-target,median};
   if(!ref&&!target)return {action:'data',median};
   return {action:target||g.cents<=ref*1.1&&quality>=60?'buy':'wait',median};
 }
 function purchaseRows(input,games){
   const normalize=s=>s.trim().toLowerCase().replace(/[™®]/g,'').replace(/\s+/g,' ');
   const byName=new Map(), byId=new Map(),entries=new Map(),duplicates=new Set();
   for(const game of games){
     const k=normalize(game.name);byName.set(k,byName.has(k)?null:game);byId.set(String(game.appid),game);
   }
   let skipped=0;
   for(const line of input.replace(/^\uFEFF/,'').split(/\r?\n/)){
     if(!line.trim())continue;
     const tab=line.includes('\t');
     const f=line.split(tab?'\t':';').map(s=>s.trim().replace(/^"|"$/g,''));
     const [d,title]=f,purchase=dateISO(d);
     const game=byId.get(title)||byName.get(normalize(title||''));
     const steam=tab&&f.length>=4&&!/^[A-Z]{3}$/i.test(f[3]);
     const sum=steam?f[3]:f[2],symbol=steam?String(sum).match(/USD|UAH|EUR|PLN|GBP|RUB|KZT|₴|грн|€|£|₽|₸|zł/iu)?.[0]:f[3];
     const unit=({"₴":"UAH","грн":"UAH","€":"EUR","£":"GBP","₽":"RUB","₸":"KZT","zł":"PLN"})[symbol?.toLowerCase()]||symbol?.toUpperCase();
     const amount=String(sum).replace(symbol||'','').replace(/^\$|\$$/g,'').replace(/[\s\u00a0]/g,'').replace(',','.');
     const paid=Math.round(Number(amount)*100);
     if(!game||!purchase||!unit||!['UAH','USD','EUR','GBP','KZT','PLN','RUB'].includes(unit)||!Number.isSafeInteger(paid)||!/^\d+(\.\d{1,2})?$/.test(amount)||
       (!steam&&f.length!==4)||steam&&!/^(purchase|купівля|покупка|придбання)(\s|$)/iu.test(f[2])){skipped++;continue;}
     if(entries.has(game.appid))duplicates.add(game.appid);
     entries.set(game.appid,{appid:game.appid,name:game.name,purchase,paid,unit});
   }
   return {rows:[...entries.values()].filter(x=>!duplicates.has(x.appid)),skipped:skipped+duplicates.size};
 }
 const api={dateISO,purchaseRows,priceRows,advice,release,sum,groups,score,basket,inventory,recap};
 if(typeof module==='object')module.exports=api;else root.M9=api;
})(globalThis);
