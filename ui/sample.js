'use strict';
window.makeSample=function(initial){
  const s=structuredClone(initial), now=Date.now(),day=86400000;
  const names=['Copper Sky','Ancient Depths','Riverlight','Lost Signal','Northwind','Orbital Drift','Frost Line','Nightfall','Echo Bay','Southbound','Silent Reef','Black Sand'];
  const art=i=>{
    const colors=['#ea824b','#5095b9','#47c6b2','#b78aff','#ffbf62','#69a0e8'];
    let ridge='';
    for(let k=0;k<3;k++){
      const p=Array.from({length:30},(_,j)=>(j*18)+','+Math.round(100+k*33+Math.cos(j*.39+i+k)*29+Math.sin(37*j+i)*8)).join(' ');
      ridge+='<polygon points="0,216 '+p+' 500,216" fill="#0e1c2c" opacity="'+(.42+k*.22)+'"/>';
    }
    return 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="460" height="215"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#10253c"/><stop offset=".72" stop-color="'+colors[i%6]+'"/></linearGradient></defs><rect width="460" height="215" fill="url(#g)"/><circle cx="'+(i%2?310:135)+'" cy="79" r="42" fill="#fff5d2"/>'+ridge+'<text x="230" y="178" text-anchor="middle" font-family="Segoe UI" font-weight="700" font-size="24" letter-spacing="4" fill="white">'+names[i].toUpperCase()+'</text></svg>');
  };
  const games=names.map((name,i)=>({appid:101+i,name,recentMinutes:i%4===1?60*i:0,released:Math.floor((now-day*(120+95*i))/1000),minutes:[0,1480,43,0,115,823,467,370,590,0,0,231][i],last:i%3?Math.floor((now-day*i*38)/1000):0,added:Math.floor((now-day*(i+18))/1000),
    price:179+50*i,currency:'UAH',story:5+i,full:9+i*3,difficulty:2+i%6,bytes:i%2?(i+1)*1e9:0,header:art(i),capsule:art(i),
    ach:{done:[0,35,3,0,7,23,35,22,19,0,0,16][i],total:35,status:'open'}}));
  Object.assign(s,{demo:true,profileKey:'sample',status:'online',account:'Demo',profile:{name:'Alex',level:26,currency:'UAH',balance:0},games,playing:[],queue:games.slice(1,4).map(g=>({...g,drops:3})),logs:[],feed:{full:games,seq:1},accountList:[],meta:{}});
  Object.assign(s.settings,{guideSeen:true,mode:'off',hidden:[],startTab:'home',selected:[]});
  const activity=Array.from({length:120},(_,i)=>({date:new Date(now-day*(119-i)).toISOString().slice(0,10),newGames:i%29===0?1:0,games:i%4?{[102+i%7]:{m:20+i%100,a:i%3}}:{}}));
  const items=Object.fromEntries(games.map((g,i)=>[g.appid,{review:95-i,critic:92-i,genre:['RPG','Indie','Action'][i%3],coop:!!(i%2)}]));
  const cards=['Nebula','Beacon','Cascade'].map((name,i)=>({name,key:name,qty:3-i,appid:102,foil:false}));
  const inventory={at:now,cards,sets:{'102:0':{at:now,price:[...cards,{key:'Sun',name:'Sun'}].map((c,i)=>({...c,price:13+i*2}))}}};
  const insights={activity,items,inventory,awards:{102:[{name:'Explorer',done:true,date:Math.floor(now/1000),rate:2.4}]},prefs:{},valuations:[],sessions:[]};
  const itemsWish=games.slice(0,8).map((g,i)=>({...g,appid:501+i,discount:80-10*i,base:50000,cents:10000+5000*i,was:'500 ₴',price:(100+50*i)+' ₴',days:70,average:39800,low:i>=4?28000:10000+5000*i,reference:[11000,15000,null,null,28000][i],source:"manual",manual:[11000,15000,null,null,28000][i],maxDiscount:80-i*10,lowAt:now,previous:50000,pinned:i===1,target:i===2?250:0,badge:['newHistorical','historical','newLocal','local'][i]||'',near:i===4,rare:i===1,samples:9,saleEnd:Math.floor((now+day*2)/1000)}));
  const wishes={at:now,items:itemsWish,currency:'UAH',country:'UA'};
  return {async action(name,b={}){
    const g=itemsWish.find(x=>x.appid===b.appid);
    if(name==='deals')return wishes;
    if(name==='chart'&&g){g.imported=b.points.length;g.points=b.points;return g.points;}
    if(name==='pricePoints'&&g?.points)return g.points;
    if(name==='pricePoints')return Array.from({length:120},(_,i)=>[now-day*(119-i),i%25<16?50000:g.cents]);
    if(name==='dealPin'&&g)g.pinned=!g.pinned;
    if(name==='dealPrice'&&g){if(b.kind==='ref')g.manual=b.price*100;else g.target=b.price;return true;}
    if(name==='insights'||name==='activity91')return insights;
    if(name==='inventory'||name==='cardSet')return inventory;
    if(name==='detail')return items[b.appid];
    if(name==='comparePrices')return {UA:g?.price||'149 ₴',US:'$9.99',DE:'9.99 €'};
    if(name==='prefs'){insights.prefs=b;return true;}
    if(name==='awards')return insights.awards[b.appid]||[];
    if(name==='market')return {prices:{102:.08,103:.09,104:.07},total:.63,known:9};
    if(name==='friends')return {total:2,online:1,playing:[],contacts:[{id:'demo',name:'River'}]};
    if(name==='compareFriend')return games.slice(0,7).map(g=>({appid:g.appid,ach:{total:35,done:g.appid%23}}));
    if(name==='items')return {app:b.app,context:b.context,items:cards.map((c,i)=>({...c,hash:c.name,marketable:true,tradable:i>0,type:'Demo'}))};
    if(name==='quoteItem')return 35;
    if(name==='settings')Object.assign(s.settings,b);
    if(name==='meta')s.meta[b.appid]=b;
    if(name==='logout')return location.reload();
    if(name==='achList')return {ok:true,list:[]};
    if(!['state','settings','dealPin','meta'].includes(name)){window.dispatchEvent(new CustomEvent('sf-error',{detail:'Demo'}));return {ok:false,text:'Demo'};}
    return structuredClone(s);
  }};
};
