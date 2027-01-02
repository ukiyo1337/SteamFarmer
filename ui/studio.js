'use strict';
window.Studio=(()=>{
 const t=(en,ru,uk)=>S?.settings.lang==='uk'?uk:S?.settings.lang==='ru'?ru:en;
 const act=(name,body)=>window.farmer.action(name,body);
 const node=(tag,cl,...kids)=>el(tag,{className:cl},...kids);
 const text=(v,cl='')=>node('span',cl,String(v??'—'));
 const dim=v=>text(v,'mute');
 const title=v=>node('h3','',v);
 const bar=(...k)=>node('div','bar',...k);
 const block=(...k)=>node('section','block v9',...k);
 const btn=(v,f,cl='')=>el('button',{type:'button',textContent:v,className:cl,onclick:f});
 const option=(k,v)=>el('option',{value:k,textContent:v});
 const select=(choices,val,fn)=>{const e=el('select',{},...choices.map(([k,v])=>option(k,v)));e.value=val;e.onchange=()=>fn(e.value);return e;};
 const input=(type,placeholder,value='')=>el('input',{type,placeholder,title:placeholder,value});
 const tick=(v,on,fn)=>node('label','bar',el('input',{type:'checkbox',checked:!!on,onchange:e=>fn(e.target.checked)}),v);
 const fmt=v=>Number(v.toFixed(1)).toLocaleString(locale());
 const release=g=>M9.release(g,locale(),S.settings.lang);
 const hours=v=>v==null?'—':fmt(v)+t(" h"," ч"," год");
 const date=v=>v?new Date(v).toLocaleDateString(locale()):'—';
 const day=86400000;
 const today=d=>{const x=new Date(d);return [x.getFullYear(),String(x.getMonth()+1).padStart(2,'0'),String(x.getDate()).padStart(2,'0')].join('-');};
 const money=(v,unit)=>v==null?'—':fmtMoney(v)+' '+(unit||'');
 const fmtMoney=v=>(v/100).toLocaleString(locale(),{maximumFractionDigits:2});
 const {sum,groups,score,basket,inventory,recap}=M9;
 const stats=entries=>node('div','stats9',...entries.map(([label,value,note])=>node('div','stat9',dim(label),node('strong','',String(value)),note?dim(note):'')));
 const none=()=>dim(t("No matching data yet","Пока нет подходящих данных","Поки немає відповідних даних"));
 const ok=()=>t("Save","Сохранить","Зберегти");
 const reload=()=>t("Refresh","Обновить","Оновити");
 const choose=()=>t("Compare","Сравнить","Порівняти");
 const currency=()=>({uah:'UAH',usd:'USD',eur:'EUR',pln:'PLN',rub:'RUB',gbp:'GBP',kzt:'KZT'}[S.settings.priceCurrency]||S.profile.currency||'USD');
 const sections=[['inventory','i-layers',()=>t("Inventory","Инвентарь","Інвентар")],['wrapped','i-share',()=>t("Activity","Активность","Активність")],['calendar','i-clock',()=>t("Calendar","Календарь","Календар")]];
 const nav=document.querySelector('.side nav'), pages=$('app');
 for(const [k,icon] of sections){
   const b=nav.querySelector('[data-tab="home"]').cloneNode(true);b.dataset.tab=k;
   b.querySelector('use').setAttribute('href','#'+icon);b.onclick=()=>openTab(k);nav.querySelector('[data-tab="settings"]').before(b);
   const div=el('div',{id:k+'9',hidden:true});div.dataset.page=k;pages.append(div);
 }
 const dlg=$('detail9');
 function dialog(label,...children){
   dlg.replaceChildren(bar(node('h2','grow',label),btn('×',()=>dlg.close())),...children);
   if(!dlg.open)dlg.showModal();dlg.scrollTop=0;
 }
 function tbl(headers,rows){
   return node('div','scroll9',node('table','table9',node('thead','',node('tr','',...headers.map(h=>node('th','',h)))),
     node('tbody','',...rows.map(cols=>node('tr','',...cols.map(v=>node('td','',v??'—')))))));
 }
 let D={},P={},owner=null,loading=false,prev='',rev=0,wishes=null,quote=null,period=30,friends=[],compare=[],roll=0,tablePage=0,filter='',lang='',lastColors='',chartDays=90;
 let profileEpoch=0,seenRev=null,cardGroup='',onlyDuplicates=false;
 const custom=id=>P.games?.[id]||{};
 const enrich=g=>({...g,...D.items?.[g.appid],...custom(g.appid)});
 const gameName=id=>byId.get(Number(id))?.name||'#'+id;
 const hasPlayed=g=>g.minutes>0||g.last>0||g.ach?.done>0;
 const done=g=>S.meta[g.appid]?.status==='done'||g.ach?.total>0&&g.ach.done===g.ach.total;
 const forgotten=g=>g.last>0&&g.last*1000<Date.now()-180*day;
 const difficulty=g=>g.difficulty?g.difficulty+'/9':'—';
 const percent=g=>g.ach?.total?Math.round(100*g.ach.done/g.ach.total)+'%':'—';
 const easy=g=>g.ach?.total&&g.ach.done<g.ach.total&&!['excluded','blocked'].includes(g.ach.status)&&g.full>0&&g.full<=20&&g.difficulty>0&&g.difficulty<=4;
 function refresh(){rev++;delete keys.games;prev='';if(S)render(S);}
 async function persist(redraw=true){
   const yes=await act('prefs',P);if(!yes)toast(L('Не удалось сохранить изменения'));if(redraw)refresh();
 }
 async function load(){
   const gen=profileEpoch, initial=seenRev===null;seenRev=S.insightRevision??0;
   loading=true;
   const [d,w,m]=await Promise.all([act(initial?'insights':'activity91'),act('deals'),act('market')]);
   if(gen!==profileEpoch)return;
   if(d){D=initial?d:{...D,...d};if(initial)P=d.prefs||{};}
   if(w)deals=wishes=w;if(m)quote=m;loading=false;refresh();
 }
 function color(g){
   if(!g ||lastColors===g.appid+':'+P.dynamic)return;
   lastColors=g.appid+':'+P.dynamic;
   const art=g.hero||g.header;
   if(!art || !/^(https:\/\/[^/]+\.steamstatic\.com\/|data:image\/svg\+xml,)/.test(art))return;
   $('hero').style.backgroundImage='linear-gradient(90deg,#111820fa 0%,#111820cb 38%,#11182040 92%),url("'+art.replace(/["\\\r\n]/g,'')+'")';
   if(!P.dynamic)return;
   const img=new Image();img.crossOrigin='anonymous';
   img.onload=()=>{
     try{
       const c=document.createElement('canvas');c.width=8;c.height=8;
       const ctx=c.getContext('2d');ctx.drawImage(img,0,0,8,8);
       const pixels=ctx.getImageData(0,0,8,8).data;let best=[],sat=-1;
       for(let i=0;i<pixels.length;i+=4){const rgb=[...pixels.slice(i,i+3)],delta=Math.max(...rgb)-Math.min(...rgb);if(delta>sat){sat=delta;best=rgb;}}
       if(P.dynamic&&lastColors===g.appid+':true')document.body.style.setProperty('--accent','rgb('+best.map(v=>Math.round(v*.55+112)).join(',')+')');
     }catch{}
   };img.src=art;
 }
 const filters=()=>[['',t("Quick filters","Быстрые фильтры","Швидкі фільтри")],['unplayed',t("Never played","Не запускал","Не запускав")],['away',t("Away for 180 days","Забытые · 180 дней","Забуті · 180 днів")],['gems',t("Hidden gems","Скрытые жемчужины","Приховані перлини")],['easy',t("Easy 100%","Лёгкие 100%","Легкі 100%")],['short',t("Under 8 h","До 8 часов","До 8 годин")],['hard',t("Hard games","Высокая сложность","Висока складність")],['installed',t("Installed","Установленные","Установлені")],['coop',t("Co-op","Кооператив","Кооператив")]];
 function match(raw){
   const g=enrich(raw);
   switch(filter){
     case 'unplayed':return !hasPlayed(g);case 'away':return forgotten(g);
     case 'gems':return g.review>=85&&g.minutes<120;
     case 'easy':return easy(g);case 'short':return g.story>0&&g.story<=8;case 'hard':return g.difficulty>=6;
     case 'installed':return g.bytes>0;case 'coop':return !!g.coop;default:return true;
   }
 }
 function panelOrder(){
   const order=Array.isArray(P.nav)?P.nav:[];
   for(const id of order){const b=[...nav.children].find(x=>x.dataset.tab===id);if(b)nav.append(b);}
   nav.append(nav.querySelector('[data-tab=settings]'));
 }
 function move(arr,key,step){const i=arr.indexOf(key),j=i+step;if(i>=0&&j>=0&&j<arr.length)[arr[i],arr[j]]=[arr[j],arr[i]];return arr;}
 function customize(){
   const names=[...nav.children].filter(b=>b.dataset.tab!=='settings');
   const widgets=widgetOrder();
   const list=node('div','rows');
   for(const b of names){
     const id=b.dataset.tab, order=names.map(x=>x.dataset.tab);
     const change=d=>{P.nav=move(order,id,d);panelOrder();persist();customize();};
     list.append(bar(text(b.textContent,'grow'),btn('↑',()=>change(-1)),btn('↓',()=>change(1))));
   }
   const items=widgets.map(([id,v])=>{
     const shift=d=>{P.order=move(widgets.map(x=>x[0]),id,d);persist();customize();};
     return bar(tick(v,!(P.off||[]).includes(id),on=>{P.off=on?(P.off||[]).filter(k=>k!==id):[...P.off||[],id];persist();}),text('','grow'),btn('↑',()=>shift(-1)),btn('↓',()=>shift(1)));
   });
   dialog(t("Customize","Настроить","Налаштувати"),node('div','split9',block(title(L('Обзор')),...items),block(title(t("Sidebar","Боковое меню","Бічне меню")),list)));
 }
 function widgetOrder(){
   const data=[['overview',t("Library totals","Сводка библиотеки","Підсумки бібліотеки")],['picks',t("For you","Для тебя","Для тебе")],['deals',L('Желаемое')],['task',t("This month","В этом месяце","Цього місяця")]];
   const index=k=>{const i=P.order?.indexOf(k)??-1;return i<0?99:i;};return data.sort((a,b)=>index(a[0])-index(b[0]));
 }
 function navLabels(){
   for(const [k,,label] of sections){const b=nav.querySelector('[data-tab='+k+']');b.querySelector('span').textContent=b.title=label();}
   if(tab!=='home')$('title').textContent=nav.querySelector('[data-tab='+tab+']')?.textContent.trim()||'';
   $('demo9').textContent=t("Explore demo","Посмотреть демо","Переглянути демо");
   const extra=[['near',t("Near historical low","До 10% от минимума","До 10% від мінімуму")],['rare',t("Rare discount","Редкая скидка","Рідкісна знижка")],['ending',t("Ends in 24 h","Осталось до суток","Залишилося до доби")]];
   for(const [v,label] of extra){const s=$('wishFilter');const o=[...s.options].find(x=>x.value===v);if(o)o.textContent=label;else s.add(option(v,label));}
   if(!$('wishSort').querySelector('[value=score]'))$('wishSort').add(option('score','Deal Score'));
 }
 function draw(logged){
   navLabels();
   if(!logged){$('toolbar').replaceChildren();if(owner!==null){owner=null;deals=wishes=null;profileEpoch++;prev='';if($('wishDetail').open)$('wishDetail').close();if(dlg.open)dlg.close();}return;}
   const key=S.profileKey||'legacy';
   if(key!==owner){owner=key;profileEpoch++;P={};D={};deals=wishes=null;seenRev=null;cardGroup='';onlyDuplicates=false;quote=null;compare=[];friends=[];filter='';prev='';lastColors='';if(dlg.open)dlg.close();load();}
   if(!loading&&seenRev!==(S.insightRevision??0)&&!document.activeElement?.closest('#together9,#wrapped9,#inventory9,#settings9'))load();
   if(loading)return;
   const tickKey=[rev,tab,S.settings.lang,S.settings.theme,S.rev,S.stats.cards,S.logs?.[0]?.t,S.update?.status,S.settings.compact,Math.floor(Date.now()/60000)].join(':');
   if(prev===tickKey)return;prev=tickKey;
   panelOrder();
   if(!P.dynamic)document.body.style.removeProperty('--accent');
   const compact=()=>api('settings',{compact:!S.settings.compact,iconMenu:!S.settings.compact});
   $('toolbar').replaceChildren(text(S.demo?'DEMO  /  9.1':'SteamFarmer   /   9.1','edition9'),text('','grow'),
     S.demo?btn(t("Exit demo","Выйти из демо","Вийти з демо"),()=>location.reload(),'demoExit'):'',
     btn(t("Customize","Настроить","Налаштувати"),customize),btn(t("Compact","Компактно","Компактно"),compact),btn('⛶  F11',()=>act('full')));
   for(const id of ['inventory','calendar','wrapped'])nav.querySelector('[data-tab='+id+']').hidden=P.hidden?.includes(id)===true;
   if(tab==='home')home();
   if(tab==='games')library();
   if(tab==='wrapped')wrapped();
   if(tab==='inventory')stock();
   if(tab==='calendar')calendar9();
   if(tab==='ach')awardsPanel();
   if(tab==='friends')together();
   if(tab==='play')planner();
   if(tab==='settings')settings();
 }
 $('demo9').onclick=async()=>{const sample=await act('preview',S);if(sample){render(sample);openTab('home');}};
 window.addEventListener('keydown',e=>{if(e.key==='F11'){e.preventDefault();act('full');}});
 window.addEventListener('sf-error',e=>toast(e.detail==='Demo'?'Demo':t("No data returned. Check your connection.","Нет данных. Проверь подключение.","Немає даних. Перевір підключення.")+' '+e.detail));
 function picks(){
   return S.games.map(enrich).filter(g=>!done(g)&&S.meta[g.appid]?.status!=='dropped'&&
     (!P.mood||P.mood==='all'||(P.mood==='short'?g.story>0&&g.story<=8:P.mood==='challenge'?g.difficulty>=6:P.mood==='calm'?g.difficulty>0&&g.difficulty<=4:!!g.coop)))
     .sort((a,b)=>weight(b)-weight(a)||a.name.localeCompare(b.name));
 }
 function weight(g){return (S.meta[g.appid]?.status==='want'?120:0)+(S.settings.favorites.includes(g.appid)?50:0)+(g.review||60)/2+(!hasPlayed(g)?22:0)+(forgotten(g)?14:0)+(g.rating||0)*5;}
 function strip(list){
   if(!list.length)return none();
   return node('div','strip9',...list.map(g=>{
     const b=btn('',()=>detail(g),'pick9');b.onmouseenter=()=>color(g);
     b.append(cover(g,true),node('strong','',g.name),dim(release(g)),dim([hours(g.story),difficulty(g),g.review?g.review+'%':null].filter(Boolean).join('  ·  ')));
     return b;
   }));
 }
 function home(){
   const games=S.games.map(enrich), total=sum(games,g=>g.ach?.total), earned=sum(games,g=>g.ach?.done);
   const picks9=picks(), list=[...picks9.slice(roll),...picks9.slice(0,roll)].slice(0,4);
   color(list[0]||games[0]);
   const hot=(wishes?.items||[]).filter(g=>g.discount>0).sort((a,b)=>score(b)-score(a)).slice(0,4);
   const challenge=monthly();
   const widgets={
     overview:()=>stats([[t("List value","Стоимость игр","Вартість ігор"),groups(games,g=>g.price,g=>g.currency),games.filter(g=>g.price!=null).length+' / '+games.length],
       [t("Not started","Не запускал","Не запускав"),games.filter(g=>!hasPlayed(g)).length,t("Unfinished","Не пройдено","Не пройдено")+' · '+games.filter(g=>!done(g)).length],
       [L('Достижения'),total?Math.round(100*earned/total)+'%':'—',earned+' / '+total],
       [t("Drops after fees","Выпадения после комиссии","Випадіння після комісії"),quote?.known?'≈ $'+quote.total:'—',t("Priced","Оценено","Оцінено")+' · '+(quote?.known||0)]]),
     picks:()=>block(bar(node('h3','grow',t("What to play next","Во что поиграть","У що пограти")),btn(t("Filters","Фильтры","Фільтри"),()=>openTab('play')),
       btn('↻',()=>{roll=(roll+4)%Math.max(1,picks9.length);home();})),strip(list)),
     deals:()=>block(bar(node('h3','grow',L('Желаемое')),btn(L('Весь список')+'  →',()=>openTab('deals'))),
       ...hot.map(g=>node('div','deal9',btn(g.name,()=>wishDetail(g),'link9'),text('−'+g.discount+'%','mint9'),text(g.price),dim('Score '+score(g)))),hot.length?'':none()),
     task:()=>block(bar(node('h3','grow',challenge.title),btn('→',()=>openTab('wrapped'))),challenge.node)};
   $('overview9').replaceChildren(...widgetOrder().filter(([k])=>!P.off?.includes(k)).map(([k])=>widgets[k]()));
 }
 function card(g){
   const c=enrich(g),b=btn((c.story?hours(c.story)+' · ':'')+(c.rating?'★ '+c.rating:'ⓘ'),()=>detail(g),'mini lens9');
   b.title=t("Game details","Карточка игры","Картка гри");return b;
 }
 function fields(){
   return {released:[t("Steam release","Выход в Steam","Вихід у Steam"),release],original:[t("Earlier release","Первый релиз","Перший реліз"),g=>g.original?shortDate(g.original):"—"],story:[t("Story","Сюжет","Сюжет"),g=>hours(g.story)],full:['100%',g=>hours(g.full)],difficulty:[t("Difficulty","Сложность","Складність"),difficulty],
     price:[t("List price","Цена","Ціна"),g=>g.price==null?'—':g.price+' '+g.currency],rating:[t("My rating","Моя оценка","Моя оцінка"),g=>g.rating?'★ '+g.rating:'—'],
     review:['Steam',g=>g.review?g.review+'%':'—'],critic:['Metacritic',g=>g.critic||'—'],ach:[L('Достижения'),percent],
     last:[t("Last played","Последний запуск","Останній запуск"),g=>date(g.last*1000)],added:[t("Added","Добавлена","Додана"),g=>date(g.added*1000)],
     bytes:[t("On disk","На диске","На диску"),g=>g.bytes?fmt(g.bytes/1073741824)+' GB':'—'],
     paid:[t("Paid","Заплачено","Сплачено"),g=>money(g.paid,g.unit)],purchase:[t("Purchase date","Дата покупки","Дата купівлі"),g=>g.purchase||'—'],
     unit:[t("Cost per hour","Цена часа","Ціна години"),g=>g.minutes>0&&g.paid!=null?money(g.paid*60/g.minutes,g.unit):'—']};
 }
 function detail(raw){
   const g=enrich(raw),m=custom(g.appid);
   const paid=input('number',t("Paid","Заплачено","Сплачено"),m.paid!=null?m.paid/100:'');paid.min=0;paid.step='.01';
   const purchase=input('date',t("Purchase date","Дата покупки","Дата купівлі"),m.purchase||'');
   const rating=input('number',t("My rating","Моя оценка","Моя оцінка"),m.rating||'');rating.min=1;rating.max=10;rating.step='.5';
   const unit=select(['UAH','USD','EUR','GBP','KZT','PLN','RUB'].map(k=>[k,k]),g.unit||currency(),()=>{});
   const compareOn=compare.includes(g.appid);
   const self=btn(compareOn?'✓ '+choose():choose(),()=>{
      if(compareOn)compare=compare.filter(x=>x!==g.appid);
      else compare=[...compare.slice(-2),g.appid];
      if(compare.length>=2)comparison();else detail(g);
   });
   const hdr=node('div','detailHero',cover(g,true),node('div','rows',title(g.genre||'Steam · '+g.appid),dim(t("Played","Наиграно","Зіграно")+' · '+hours(g.minutes/60)),bar(self,btn('Steam ↗',()=>storePage(g.appid)),btn('✎',()=>{dlg.close();editMeta(g);}))));
   const entries=Object.values(fields()).map(([label,value])=>node('div','pair9',dim(label),text(value(g))));
   dialog(g.name,hdr,node('div','facts9',...entries),bar(
     btn(t("Fetch ratings","Загрузить рейтинги","Завантажити рейтинги"),async e=>{
       e.currentTarget.disabled=true;const d=await act('detail',{appid:g.appid});if(d){D.items[g.appid]=d;refresh();}if(dlg.open)detail(g);
     }),btn(t("Rarity","Редкость","Рідкість"),()=>rarities(g)),btn(t("Regional prices","Цены по регионам","Ціни за регіонами"),()=>priceRegions(g))),
     bar(node('label','stack9',paid.title,paid),unit,node('label','stack9',purchase.title,purchase),node('label','stack9',rating.title+' /10',rating),
     btn(ok(),async()=>{
       if(!paid.reportValidity()||!rating.reportValidity()||!purchase.reportValidity())return;
       (P.games||={})[g.appid]={paid:paid.value===''?null:Math.round(Number(paid.value)*100),unit:unit.value,purchase:purchase.value,rating:Number(rating.value)||null};
       await persist();detail(raw);
     },'primary')),dim(t("Enter the actual price and date from your purchase history.","Введи сумму и дату из истории покупок.","Введи суму й дату з історії покупок.")));
 }
 function comparison(){
   const games=compare.map(id=>byId.get(id)).filter(Boolean).map(enrich);
   dialog(choose(),tbl(['',...games.map(g=>g.name)],Object.values(fields()).map(([label,v])=>[label,...games.map(v)])),
     bar(btn(t("Clear","Очистить","Очистити"),()=>{compare=[];dlg.close();library();}),btn('＋',()=>dlg.close())));
 }
 function library(){
   const table=btn(t("Columns","Столбцы","Стовпці"),()=>{
     const active=P.columns||['released','story','full','review','difficulty','last','bytes'];
     dialog(table.textContent,...Object.entries(fields()).map(([k,[label]])=>tick(label,active.includes(k),yes=>{
       P.columns=active;if(yes)active.push(k);else active.splice(active.indexOf(k),1);persist();
     })));
   });
   const switcher=btn(t("Table","Таблица","Таблиця"),()=>{tablePage=0;tableView();});
   const saved=select([['',t("Collections","Коллекции","Колекції")],...(P.collections||[]).map((c,i)=>[String(i),c.name])],'',index=>{
     const c=P.collections[index];if(!c)return;
     filter=c.filter;$('search').value=c.q;$('filter').value=prefs.filter=c.type;$('sort').value=prefs.sort=c.sort;$('tag').value=c.tag;refresh();
   });
   const add=btn('＋',()=>{
     const name=input('text',t("Name","Название","Назва"));
     dialog(t("Smart collection","Умная коллекция","Розумна колекція"),name,btn(ok(),()=>{
       if(!name.value.trim())return;
       (P.collections||=[]).push({name:name.value.trim().slice(0,55),filter,q:$('search').value,type:prefs.filter,sort:prefs.sort,tag:$('tag').value});dlg.close();persist();
     }),...(P.collections||[]).map((c,i)=>bar(text(c.name,'grow'),btn('×',()=>{P.collections.splice(i,1);dlg.close();persist();}))));
   });
   $('library9').replaceChildren(bar(select(filters(),filter,v=>{filter=v;shown=PAGE;renderGames();}),saved,add,switcher,table,btn(choose()+' · '+compare.length,comparison)));
 }
 function tableView(){
   const list=filtered().map(enrich),keys=P.columns||['released','story','full','review','difficulty','last','bytes'];
   const cols=keys.map(k=>fields()[k]).filter(Boolean);
   const rows=list.slice(tablePage*60,tablePage*60+60).map(g=>[tick(g.name,compare.includes(g.appid),yes=>{
      compare=yes?[...compare.slice(-2),g.appid]:compare.filter(id=>id!==g.appid);tableView();
    }),btn('ⓘ',()=>detail(g)),...cols.map(([,f])=>f(g))]);
   dialog(L('Библиотека'),bar(btn(choose()+' · '+compare.length,comparison),btn('‹',()=>{tablePage=Math.max(0,tablePage-1);tableView();}),text((tablePage+1)+' / '+Math.max(1,Math.ceil(list.length/60))),btn('›',()=>{if((tablePage+1)*60<list.length)tablePage++;tableView();})),
     tbl([L('Игра'),'',...cols.map(([v])=>v)],rows));
 }
 async function priceRegions(g){
   const target=node('div','rows',dim('…'));
   const d=dlg.open?dlg:$('wishDetail');
   d.querySelector('.regions9')?.remove();target.classList.add('regions9');d.append(target);target.scrollIntoView({block:'nearest'});
   const v=await act('comparePrices',{appid:g.appid});
   target.replaceChildren(bar(...Object.entries(v||{}).map(([cc,n])=>text(cc+'  '+n,'badge'))),...(Object.keys(v||{}).length?[]:[none()]));
 }
 function dealNotes(g,notes){
   if(g.near)notes.push(t("Near historical low","До 10% от минимума","До 10% від мінімуму"));
   if(g.rare)notes.push(t("Rare discount","Редкая скидка","Рідкісна знижка"));
   if(g.saleEnd>Date.now()/1000)notes.push('◷ '+hours((g.saleEnd-Date.now()/1000)/3600));
   if(score(g)!=null)notes.push('Score '+score(g));
 }
 function dealsView(list){
   const known=list.filter(g=>g.cents!=null);
   const cap=btn(t("Build a basket","Собрать корзину","Зібрати кошик"),()=>{
     let amount=input('number',deals.currency,$('wishBudget').value);amount.min=0;amount.step='.01';
     const box=node('div','rows');
     const run=()=>{
       const {cost,picks}=basket(list,Math.round(Number(amount.value)*100));
       box.replaceChildren(title(wishAmount(cost)),...picks.map(g=>bar(text(g.name,'grow'),text(g.price),btn('Steam ↗',()=>storePage(g.appid)))),picks.length?'':none());
     };
     amount.oninput=run;run();
     dialog(cap.textContent,dim(t("Favorites first, then Deal Score. No purchases are made.","Сначала избранное, затем Deal Score. Покупки не совершаются.","Спершу обране, потім Deal Score. Покупки не здійснюються.")),bar(amount,deals.currency),box);
   });
   $('deals9').replaceChildren(bar(text(known.length?wishAmount(sum(known,g=>g.cents)):'—','total9'),dim(known.length+' / '+list.length),
     text(L('Экономия')+' · '+wishAmount(sum(known,Wish.savings)),'mint9'),text('','grow'),cap));
 }
 function price(g,points){
   const ref=g.lowest||g.reference||(g.days>1?g.low:null), sc=score(g);
   const unit=deals.currency,country=deals.country,gen=profileEpoch;
   const extra=node('div','rows');
   async function updateChart(b){
     extra.replaceChildren(dim("…"));
     const rows=await act('chart',{appid:g.appid,country,...b});
     if(gen!==profileEpoch||!extra.isConnected)return;
     if(!Array.isArray(rows)){extra.replaceChildren(none());return;}
     await loadDeals();
     if(!extra.isConnected||deals?.country!==country)return;
     const fresh=deals.items.find(x=>x.appid===g.appid);if(!fresh)return;
     $('wishDetail').close();await wishDetail(fresh);
   }
   const imports=btn(t("Import prices","Импорт цен","Імпорт цін"),()=>{
     const box=el('textarea',{rows:4,placeholder:'2026-01-25;119.99;'+unit});
     const note=dim('');
     extra.replaceChildren(dim(t("Paste price history for this Steam region only","Вставь историю цен только для этого региона Steam","Встав історію цін лише для цього регіону Steam")+' · '+country+' / '+unit),box,bar(btn(ok(),()=>{
       const values=M9.priceRows(box.value,unit);
       if(!values.length){note.textContent=t("Check date, price and currency","Проверь дату, цену и валюту","Перевір дату, ціну та валюту");return;}
       updateChart({points:values});
     }),g.imported?btn(t("Clear imported","Убрать импорт","Очистити імпорт"),()=>updateChart({points:[]})):'',note));
   });
   const budget=$('wishUnit').textContent===unit?Math.round(Number($('wishBudget').value)*100):0;
   const verdicts={budget:t("Above budget","Выше бюджета","Понад бюджет"),target:t("Wait for your target","Подожди до целевой цены","Зачекай на цільову ціну"),
     buy:t("Worth considering","Стоит присмотреться","Варто розглянути"),wait:t("Keep watching","Следи за ценой","Стеж за ціною"),
     data:t("Insufficient data","Не хватает данных","Бракує даних")};
   const analysis=M9.advice(g,points,budget),advice=verdicts[analysis.action];
   $('wishDetail').querySelector('.regions9')?.remove();
   const conditions=[];
   if(analysis.gap>0)conditions.push(t("Above limit by","Сверх лимита на","Перевищення на")+' '+wishAmount(analysis.gap));
   if(analysis.median)conditions.push(t("Median sample","Медиана замеров","Медіана вимірів")+' '+wishAmount(analysis.median));
   if(g.target)conditions.push(t("Target","Цель","Ціль")+' '+wishAmount(Math.round(g.target*100)));
   if(g.pinned)conditions.push('★ '+L('Избранное'));
   if(g.near)conditions.push(t("Within 10% of the low","До 10% от минимума","До 10% від мінімуму"));
   if(g.rare)conditions.push(t("Rare discount","Редкая скидка","Рідкісна знижка"));
   if(g.saleEnd*1000>Date.now())conditions.push('◷ '+new Date(g.saleEnd*1000).toLocaleString(locale()));
   const desc=dim('');const graph=node('div','graph9');
   const renderGraph=()=>{
     const a=points.filter(([d])=>d>=Date.now()-day*chartDays);
     const hi=Math.max(1,...a.map(([,p])=>p));
     graph.replaceChildren(...a.map(([d,p])=>{
       const b=node('i','');b.style.height=100*p/hi+'%';b.title=date(d)+' · '+wishAmount(p);return b;
     }));desc.textContent=a.length?date(a[0][0])+' — '+date(a.at(-1)[0])+' · '+wishAmount(Math.min(...a.map(([,p])=>p)))+' – '+wishAmount(hi):'—';
   };
   const verdict=sc==null?'—':!ref?t("Insufficient history","Мало данных","Мало даних"):g.cents<=ref?t("At the known low","На уровне минимума","На рівні мінімуму"):t("Above the low","Выше минимума","Вище мінімуму")+' +'+Math.round((g.cents/ref-1)*100)+'%';
   $('record9').replaceChildren(bar(text('Deal Score  '+(sc??'—')+'/100','mint9'),text(verdict),text(advice)),dim(conditions.join(' · ')),
      dim(t("Observed average, up to 365 days","Средняя по замерам за срок до года","Середня за вимірами до року")+' · '+wishAmount(g.average)+'  /  '+(g.days||0)+' '+t("days","дн.","дн.")),
      dim(t("Best discount seen","Лучшая скидка за наблюдения","Найкраща знижка за спостереження")+' · '+(g.maxDiscount??'—')+'%   ·   '+t("Last low","Дата минимума","Дата мінімуму")+' '+date(g.lowAt)),
      bar(...[30,90,180,365].map(n=>btn(n+' '+t("d","д","д"),()=>{chartDays=n;renderGraph();})),btn(t("Regions","Регионы","Регіони"),()=>priceRegions(g))),graph,desc,bar(imports,deals.connected?btn('IsThereAnyDeal ↓',()=>updateChart({})):'',dim('ITAD · '+(g.remote||0)+'   /   CSV · '+(g.imported||0))),extra);
   renderGraph();
 }
 function stock(){
   const inv=D.inventory;
   const sync=btn(reload(),async e=>{
     const button=e.currentTarget;button.disabled=true;button.textContent='…';
     const res=await act('inventory');if(res?.cards)D.inventory=res;stock();
   },'primary');
   const heading=bar(title(t("Steam trading cards","Карточки Steam","Картки Steam")),dim(date(inv?.at)),text('','grow'),btn(t("All items","Все предметы","Усі предмети"),itemBrowser,"items91"),sync);
   const root=$('inventory9');
   if(!inv?.cards){root.replaceChildren(block(heading,dim(t("Refresh to load your trading cards. A Steam session is required.","Обнови для загрузки карточек. Нужна сессия Steam.","Онови для завантаження карток. Потрібен сеанс Steam."))));return;}
   const v=inventory(inv);
   const options=new Map(v.cards.map(c=>[c.appid+':'+Number(c.foil),gameName(c.appid)+(c.foil?' · Foil':'')]));
   let game=options.has(cardGroup)?cardGroup:'',duplicates=onlyDuplicates;
   const table=node('div','rows');
   function renderItems(){
     const list=v.cards.filter(c=>(!game||c.appid+':'+Number(c.foil)===game)&&(!duplicates||c.qty>1));
     const rows=list.map(c=>[gameName(c.appid),c.name,c.qty,Math.max(0,c.qty-1),money(c.price,'USD')]);
     const set=v.sets.find(s=>s.id===game);
     table.replaceChildren(set?bar(dim(t("Missing for one badge","Не хватает для значка","Бракує для значка")+' · '+set.missing.length),text(money(set.cost,'USD')),dim(date(set.at)),dim(set.missing.map(c=>c.name).join(', '))):'',
       rows.length?tbl([L('Игра'),t("Card","Карточка","Картка"),'×',t("Duplicates","Дубли","Дублікати"),'USD'],rows):none());
   }
   const games=select([['',L('Все игры')],...options],game,val=>{cardGroup=game=val;fetchButton.disabled=!game;renderItems();});
   const fetchButton=btn(t("Check set prices","Оценить набор","Оцінити набір"),async e=>{
     if(!game)return;const [id,foil]=game.split(':');const b=e.currentTarget;b.disabled=true;
     const value=await act('cardSet',{appid:Number(id),foil:foil==='1'});b.disabled=false;
     if(value?.cards){D.inventory=value;const d=await act('insights');D.valuations=d?.valuations||[];stock();const selector=$('inventory9').querySelector('select');selector.value=game;selector.onchange();}
   });fetchButton.disabled=!game;
   const series=(D.valuations||[]).slice(-12).reverse().map(x=>[new Date(x.at).toLocaleString(locale()),money(x.cents,'USD'),x.known+' / '+x.total]);
   root.replaceChildren(heading,stats([[t("All cards","Всего карт","Усього карток"),v.qty],[t("Duplicates","Дубли","Дублікати"),v.duplicates],
     [t("Known value","Известная стоимость","Відома вартість"),v.known?money(v.gross,'USD'):'—',v.known+' / '+v.qty],
     [t("Duplicate proceeds","Продажа дублей","Продаж дублів"),v.known?'≈ '+money(v.net,'USD'):'—',t("Estimated after fees","Оценка после комиссии","Оцінка після комісії")]]),
     block(bar(games,fetchButton,tick(t("Duplicates only","Только дубли","Лише дублікати"),duplicates,x=>{onlyDuplicates=duplicates=x;renderItems();})),table),
     block(title(t("Valuation history","История оценки","Історія оцінки")),dim(t("Only priced Steam listings count. Compare snapshots with similar coverage.","Учитываются доступные лоты Steam. Сравнивай замеры с одинаковым охватом.","Враховано доступні лоти Steam. Порівнюй виміри з однаковим охопленням.")),series.length?tbl(['','USD',t("Coverage","Охват","Охоплення")],series):none()));
   renderItems();
 }
 function monthly(){
   const start=today(Date.now()).slice(0,7)+'-01',r=recap(D.activity||[],start);
   const type=P.challenge||'days',target=Number(P.goal)||10;
   const value=type==='days'?r.active:type==='hours'?r.minutes/60:r.ach;
   const name=type==='days'?t("Active days","Активные дни","Активні дні"):type==='hours'?t("Hours","Часы","Години"):L('Достижения');
   return {title:t("Monthly challenge","Задача месяца","Завдання місяця"),node:node('div','stack9',text(name+' · '+fmt(value)+' / '+target),el('progress',{max:target,value:Math.min(value,target)}))};
 }
 function purchases(){
   const gen=profileEpoch;
   const preview=node('div','rows'),inputBox=el('textarea',{rows:4,placeholder:'2026-01-25;'+(S.games[0]?.appid||'AppID')+';149.99;UAH'});
   const file=el('input',{type:'file',accept:'.csv,.txt,.tsv,.htm,.html'});
   function review(){
     const {rows,skipped}=M9.purchaseRows(inputBox.value,S.games);
     const keep=new Set(rows.filter(x=>custom(x.appid).paid==null).map(x=>x.appid));
     const save=btn(ok(),async()=>{
       if(gen!==profileEpoch||!keep.size)return;
       const next={...P.games};
       for(const {appid,paid,purchase,unit} of rows)if(keep.has(appid))next[appid]={...next[appid],paid,purchase,unit};
       const updated={...P,games:next};
       save.disabled=true;
       const yes=await act('prefs',updated);
       if(gen!==profileEpoch)return;
       if(!yes){toast(L('Не удалось сохранить изменения'));save.disabled=false;return;}
       P=updated;dlg.close();refresh();
     },'primary importSave91');
     const count=()=>{save.disabled=!keep.size;save.textContent=ok()+' · '+keep.size;};
     const table=rows.map(x=>[tick(x.name,keep.has(x.appid),v=>{if(v)keep.add(x.appid);else keep.delete(x.appid);count();}),x.purchase,money(x.paid,x.unit),money(custom(x.appid).paid,custom(x.appid).unit)]);
     count();
     preview.replaceChildren(bar(text(t("Matched","Совпало","Збігів")+' · '+rows.length),dim(t("Skipped or ambiguous","Пропущено или неоднозначно","Пропущено або неоднозначно")+' · '+skipped),save),
       table.length?tbl([L('Игра'),t("Date","Дата","Дата"),t("Paid","Заплачено","Сплачено"),t("Previous","Раньше","Раніше")],table):none());
   }
   const parse=btn(t("Preview","Проверить","Перевірити"),review,'review91');
   inputBox.oninput=()=>preview.replaceChildren();
   file.onchange=async()=>{
     const f=file.files?.[0];if(!f)return;
     if(f.size>10e6){toast("10 MB");return;}
     const raw=await f.text();
     if(gen!==profileEpoch||!inputBox.isConnected)return;
     if(/\.html?$/i.test(f.name)){
       const tpl=document.createElement('template');tpl.innerHTML=raw;
       const rows=[];
       for(const row of tpl.content.querySelectorAll('tr')){
         const get=k=>row.querySelector('.wht_'+k)?.textContent?.replace(/\s+/g,' ').trim()||'';
         const item=row.querySelector('.wht_items');
         if(!item||item.querySelectorAll('a').length>1||item.querySelector('br'))continue;
         rows.push(['date','items','type','total'].map(get).join('\t'));
       }
       inputBox.value=rows.join('\n');
     }else inputBox.value=raw;
     review();
   };
   dialog(t("Import purchases","Импорт покупок","Імпорт покупок"),
     dim(t("Open Steam history, save the loaded page as HTML and select it here. Or paste rows from a table.","Открой историю Steam, сохрани загруженную страницу как HTML и выбери её здесь. Можно вставить строки из таблицы.","Відкрий історію Steam, збережи завантажену сторінку як HTML і вибери її тут. Можна вставити рядки з таблиці.")),
     bar(btn("Steam ↗",()=>act('storeHistory')),file),dim("YYYY-MM-DD · AppID · 149.99 · UAH"),inputBox,bar(parse),
     dim(t("Check refunds and gifts before saving. Unmatched items are skipped. Existing prices are unchecked.","Проверь возвраты и подарки перед сохранением. Игры без совпадения пропускаются. Сохранённые цены по умолчанию защищены.","Перевір повернення та подарунки перед збереженням. Ігри без збігу пропускаються. Збережені ціни початково захищені.")),preview);
 }
 function wrapped(){
   const after=today(Date.now()-(period-1)*day), r=recap(D.activity||[],after),best=r.top[0],c=monthly();
   const dataList=S.games.map(enrich);
   const recent=dataList.filter(g=>g.recentMinutes>0).sort((a,b)=>b.recentMinutes-a.recentMinutes);
   const genre=new Map();
   for(const [id,min] of r.top){const name=D.items?.[id]?.genre;if(name)genre.set(name,(genre.get(name)||0)+min);}
   const fav=[...genre].sort((a,b)=>b[1]-a[1])[0]?.[0]||'—';
   const longest=Math.max(0,...(D.sessions||[]).filter(s=>today(s.at)>=after).map(s=>(s.end-s.at)/3600000));
   const heat=node('div','heat9'),days=new Map(r.rows.map(x=>[x.date,x]));
   for(let i=period-1;i>=0;i--){
     const k=today(Date.now()-i*day),d=days.get(k),m=sum(Object.values(d?.games||{}),g=>g.m);
     const tile=node('i','');tile.title=k+' · '+hours(m/60);if(m){tile.style.background='var(--accent)';tile.style.opacity=String(Math.min(1,.26+m/240));}heat.append(tile);
   }
   const goals=input('number','1–1000',P.goal||10);goals.min=1;goals.max=1000;
   const challenge=select([['days',t("Days","Дни","Дні")],['hours',t("Hours","Часы","Години")],['ach',L('Достижения')]],P.challenge||'days',x=>{P.challenge=x;persist();});
   const games=dataList.filter(g=>!done(g)),backlog=sum(games,g=>g.story),paid=games.filter(g=>!hasPlayed(g)&&g.paid>0);
   const week=input('number',t("Hours per week","Часов в неделю","Годин на тиждень"),P.week||7);week.min=1;week.max=168;week.onchange=()=>{if(week.reportValidity()&&week.value){P.week=Number(week.value);persist();}};
   const lines=[[t("Playtime added","Прирост часов","Приріст годин"),hours(r.minutes/60)],[t("Active days","Активных дней","Активних днів"),r.active],[L('Достижения'),'+'+r.ach],[t("Games added","Добавлено игр","Додано ігор"),r.newGames]];
   function share(){
     const canvas=el('canvas',{width:1200,height:675}),ctx=canvas.getContext('2d');
     const grad=ctx.createLinearGradient(0,0,1200,675);grad.addColorStop(0,'#112633');grad.addColorStop(1,'#18152e');ctx.fillStyle=grad;ctx.fillRect(0,0,1200,675);
     const say=(s,x,y,size,color='#f4fffb',width=1040)=>{ctx.fillStyle=color;ctx.font='650 '+size+'px Segoe UI';ctx.fillText(s,x,y,width);};
     say('STEAMFARMER    /    WRAPPED',66,83,28,'#87e4c7');say(after+'   –   '+today(Date.now()),760,83,24,'#abc1cd');
     say(best?gameName(best[0]):'SteamFarmer',66,202,72);
     lines.forEach(([k,v],i)=>{say(String(v),66+i*282,344,54,'#a8f5d7',245);say(k,66+i*282,386,23,'#ccdce3',252);});
     r.rows.slice(-80).forEach((d,i)=>{const m=sum(Object.values(d.games),g=>g.m);ctx.fillStyle=m?'#64d6b6':'#294255';ctx.fillRect(66+i*13,568-Math.min(m,300)*.4,9,Math.max(4,Math.min(m,300)*.4));});
     say(t("Recorded changes","По данным наблюдений","За даними спостережень")+(S.demo?' · DEMO':''),66,628,21,'#adc0cd');
     dialog('SteamFarmer Wrapped',canvas,bar(...['saveImage','copyImage'].map((method,i)=>btn(i?t("Copy","Копировать","Копіювати"):'PNG ↓',async()=>{const res=await act(method,{wrapped:true,image:canvas.toDataURL()});if(res?.ok)dlg.close();toast(res?.text);}))));
   }
   $('wrapped9').replaceChildren(bar(...[7,30,365].map(n=>btn(n+' '+t("days","дней","днів"),()=>{period=n;wrapped();},period===n?'primary':'')),text('','grow'),btn(t("Import purchases","Импорт покупок","Імпорт покупок"),purchases,'import91'),btn('Wrapped ↗',share)),
     stats(lines),recent.length?block(title(t("Steam · last 14 days","Steam · за 14 дней","Steam · за 14 днів")+' · '+hours(sum(recent,g=>g.recentMinutes)/60)),
       ...recent.slice(0,6).map(g=>bar(btn(g.name,()=>detail(g),'link9'),dim(hours(g.recentMinutes/60))))):'',block(title(t("Activity","Активность","Активність")),heat,dim(t("Changes measured since first sync. Gaps are attributed to the next check.","Изменения с первой синхронизации. После перерыва прирост записывается в день проверки.","Зміни з першої синхронізації. Після перерви приріст віднесено до дня перевірки.")),
     stats([[t("Top game","Игра периода","Гра періоду"),best?gameName(best[0]):'—'],[t("Top known genre","Жанр по известным данным","Жанр за відомими даними"),fav],[t("Longest app session","Длиннейшая сессия в приложении","Найдовша сесія в застосунку"),longest?hours(longest):'—']])),
     node('div','split9',block(title(c.title),c.node,bar(challenge,goals,btn(ok(),()=>{if(goals.value&&goals.reportValidity()){P.goal=Number(goals.value);persist();}}))),
     block(title('Backlog'),text(hours(backlog)+' · '+games.filter(g=>g.story).length+' / '+games.length),bar(week,dim(week.title)),text('≈ '+fmt(backlog/(P.week||7)/52)+' '+t("years of full stories","года на полные сюжеты","року на повні сюжети")))),
     block(title(t("Purchases","Покупки","Покупки")),dim(t("From entered prices","По введённым суммам","За введеними сумами")),text(groups(dataList,g=>g.paid==null?null:g.paid/100,g=>g.unit)),text(t("Never launched","Не запускал","Не запускав")+' · '+groups(paid,g=>g.paid/100,g=>g.unit)),...paid.slice().sort((a,b)=>b.paid-a.paid).slice(0,12).map(g=>bar(text(g.name,'grow'),money(g.paid,g.unit)))));
 }
 function planner(){
   const mood=select([['all',t("Any mood","Любое настроение","Будь-який настрій")],['calm',t("Relax","Отдохнуть","Відпочити")],['challenge',t("Challenge","Вызов","Виклик")],['short',t("Short story","Короткий сюжет","Короткий сюжет")],['coop',t("Together","Вместе","Разом")]],P.mood||'all',v=>{P.mood=v;roll=0;persist();});
   const list=picks(),plan=S.games.filter(g=>['want','playing'].includes(S.meta[g.appid]?.status)).map(enrich);
   const rows=plan.map(g=>[btn(g.name,()=>editMeta(g),'link9'),hours(g.story),difficulty(g),L(PLAY_STATUS[S.meta[g.appid].status])]);
   $('plans9').replaceChildren(block(bar(title(t("Personal picks","Мои рекомендации","Мої рекомендації")),mood,btn('↻',()=>{roll=(roll+4)%Math.max(1,list.length);planner();})),strip([...list.slice(roll),...list.slice(0,roll)].slice(0,4)),
    dim(t("Based on your ratings, list, favorites and last launch.","Учитываются оценки, планы, избранное и последний запуск.","Враховано оцінки, плани, обране й останній запуск.")),
    title(t("My backlog","План прохождения","План проходження")+' · '+hours(sum(plan,g=>g.story))),rows.length?tbl([L('Игра'),fields().story[0],fields().difficulty[0],''],rows):none()));
 }
 function friendPicker(awards,onReady){
   const hint=dim('…'), wrap=bar(hint), gen=profileEpoch;
   act('friends').then(data=>{
     if(gen!==profileEpoch)return;
     const contacts=data?.contacts||[];
     if(!contacts.length){hint.textContent=t("No friends available","Нет доступных друзей","Немає доступних друзів");return;}
     const list=select(contacts.map(x=>[x.id,x.name]),contacts[0].id,()=>{hint.textContent='';});
     list.className='friend91';
     const go=btn(t("Compare via Steam","Сравнить через Steam","Порівняти через Steam"),async()=>{
       list.disabled=go.disabled=true;hint.textContent='…';
       const common=await act('compareFriend',{id:list.value,awards});
       list.disabled=go.disabled=false;
       if(gen!==profileEpoch||!wrap.isConnected)return;
       const available=common?.filter(g=>!awards||g.ach?.total)||[];
       hint.textContent=common==null||awards&&common.length&&!available.length?
         t("Profile is private or Steam returned no data","Профиль скрыт или Steam не вернул данные","Профіль закритий або Steam не надав даних"):
         t("Shared games","Общие игры","Спільні ігри")+' · '+available.length;
       onReady(available);
     },'primary compare91');
     hint.textContent='';wrap.replaceChildren(list,go,hint);
   });
   return wrap;
 }
 function itemBrowser(){
   const gen=profileEpoch, list=node('div','rows'),summary=dim(''), app=input('number','AppID',753), context=input('number','Context ID',6);
   const presets=select([['753:6','Steam Community'],['730:2','Counter-Strike 2'],['570:2','Dota 2'],['440:2','Team Fortress 2'],[':',t("Other inventory","Другой инвентарь","Інший інвентар")]],'753:6',v=>{[app.value,context.value]=v.split(':');});
   const q=input('search',t("Search items","Поиск предметов","Пошук предметів"));
   const controls=node('div','bar');let inventory,limit=60;
   const visible=()=>inventory.items.filter(x=>(x.name+' '+x.type).toLowerCase().includes(q.value.trim().toLowerCase())&&(kind.value!=='sale'||x.marketable)&&(kind.value!=='trade'||x.tradable)&&(kind.value!=='dup'||x.qty>1));
   const kind=select([['all',t("All","Все","Усі")],['sale',t("Marketable","Можно продать","Можна продати")],['trade',t("Tradable","Можно обменять","Можна обміняти")],['dup',t("Duplicates","Дубли","Дублікати")]],'all',()=>{limit=60;drawRows();});
   function drawRows(){
     if(!inventory)return;
     const items=visible(), priced=items.filter(x=>x.price>0);
     summary.textContent=items.length+' / '+inventory.items.length+' · × '+sum(items,x=>x.qty)+' · '+t("Priced","Оценено","Оцінено")+' '+priced.length+' · '+(priced.length?money(sum(priced,x=>x.price*x.qty),'USD'):'—');
     const rows=items.slice(0,limit).map(x=>[x.name,x.type,x.qty,x.tradable?'✓':'—',!x.marketable||!x.hash?'—':btn(x.price?money(x.price,'USD'):t("Get price","Узнать цену","Дізнатись ціну"),async e=>{
       const active=inventory,button=e.currentTarget;button.disabled=true;button.textContent='…';
       const p=await act('quoteItem',{app:active.app,hash:x.hash});
       if(active!==inventory||gen!==profileEpoch)return;
       if(p>0){x.price=p;drawRows();}else{button.disabled=false;button.textContent=t("No quote","Нет цены","Немає ціни");}
     })]);
     list.replaceChildren(rows.length?tbl([t("Item","Предмет","Предмет"),t("Type","Тип","Тип"),'×',t("Trade","Обмен","Обмін"),'USD'],rows):none(),
       items.length>limit?btn('+ 60',()=>{limit+=60;drawRows();}):'');
   }
   q.oninput=()=>{limit=60;drawRows();};
   const loadButton=btn(reload(),async()=>{
     const a=Number(app.value),c=Number(context.value);
     if(![a,c].every(n=>Number.isSafeInteger(n)&&n>0&&n<=4294967295))return;
     inventory=null;list.replaceChildren();controls.replaceChildren();summary.textContent='…';
     loadButton.disabled=app.disabled=context.disabled=presets.disabled=true;
     const res=await act('items',{app:a,context:c});
     loadButton.disabled=app.disabled=context.disabled=presets.disabled=false;
     if(gen!==profileEpoch||!list.isConnected)return;
     if(!res?.items){summary.textContent=t("Inventory unavailable","Инвентарь недоступен","Інвентар недоступний");return;}
     inventory=res;limit=60;q.value='';kind.value='all';controls.replaceChildren(text(a+' / '+c),q,kind);drawRows();
   },'primary fetchItems91');
   dialog(t("All items","Все предметы","Усі предмети"),bar(presets,'AppID',app,'Context',context,loadButton),dim(t("Prices are checked on demand in USD, before fees.","Цены запрашиваются поштучно в USD до комиссии.","Ціни запитуються поштучно в USD до комісії.")),controls,summary,list);
 }
 function together(){
   const ids=el('textarea',{placeholder:'AppID · CSV',rows:2,value:friends.join(', ')});
   const results=node('div','rows');
   const run=()=>{
     friends=[...new Set(ids.value.split(/\r?\n/).flatMap(line=>line.includes(';')?line.split(';').filter(x=>/^\d+$/.test(x)).slice(0,1):line.split(/[,\s]+/)).map(Number).filter(n=>Number.isSafeInteger(n)&&n>0))];
     const list=friends.map(id=>byId.get(id)).filter(Boolean).map(enrich).filter(g=>g.coop!==false).sort((a,b)=>Number(!!b.coop)-Number(!!a.coop));
     results.replaceChildren(...(list.length?list.map(g=>bar(btn(g.name,()=>detail(g),'link9'),dim(g.coop?'Co-op':t("Check game modes","Уточни режимы","Уточни режими")))):[none()]));
   };
   $('together9').replaceChildren(block(title('Play Together'),friendPicker(false,common=>{ids.value=common.map(g=>g.appid).join(', ');run();}),dim(t("Paste a friend’s AppIDs. Fetch ratings in game details to verify co-op.","Вставь AppID друга. Загрузи рейтинги в карточке игры для проверки кооператива.","Встав AppID друга. Завантаж рейтинги в картці гри для перевірки кооперативу.")),ids,bar(btn(choose(),run),btn('×',()=>{ids.value='';run();})),results));if(friends.length)run();
 }
 async function rarities(g){
   dialog(g.name,dim('…'));
   const a=await act('awards',{appid:g.appid});if(!dlg.open)return;
   if(!a){dlg.replaceChildren(none(),btn('×',()=>dlg.close()));return;}
   D.awards[g.appid]=a;
   dialog(g.name,tbl([L('Достижения'),'Steam %',''],a.sort((u,v)=>(u.rate??101)-(v.rate??101)).map(x=>[x.name,x.rate==null?'—':fmt(x.rate)+'%',x.done?date(x.date*1000):x.blocked?'🔒':'—'])));
 }
 function awardsPanel(){
   const b=btn(t("Easy 100%","Лёгкие 100%","Легкі 100%"),()=>dialog(b.textContent,...S.games.map(enrich).filter(easy).sort((a,b)=>a.full-b.full).map(g=>bar(btn(g.name,()=>rarities(g),'link9'),dim(hours(g.full)+' · '+difficulty(g)))),dim('≤ 20 h · ≤ 4/9')));
   const filterBlocked=btn(t("Unavailable","Недоступные","Недоступні"),()=>dialog(filterBlocked.textContent,...S.games.filter(g=>g.ach?.status==='blocked'||g.ach?.protected>0).map(g=>btn(g.name,()=>rarities(g))),dim('Steam · '+L('Достижения'))));
   const rare=btn(t("Rarest unlocked","Редкие полученные","Рідкісні отримані"),()=>{
     const list=Object.entries(D.awards||{}).flatMap(([id,rows])=>rows.filter(a=>a.done&&a.rate!=null).map(a=>[gameName(id),a.name,a.rate])).sort((a,b)=>a[2]-b[2]);
     dialog(rare.textContent,dim(t("Check rarity from game details.","Загрузи редкость в карточке игры.","Завантаж рідкість у картці гри.")),list.length?tbl([L('Игра'),L('Достижения'),'Steam %'],list.slice(0,100)):none());
   });
   $('awards9').replaceChildren(bar(b,filterBlocked,rare,btn(t("Compare players","Сравнить игроков","Порівняти гравців"),comparePlayer)));
 }
 function comparePlayer(){
   const area=el('textarea',{rows:4,placeholder:'SteamFarmer CSV'});
   const box=node('div','rows');
   dialog(choose(),friendPicker(true,common=>{
     const rows=common.filter(g=>byId.get(g.appid)?.ach?.total).map(g=>[gameName(g.appid),percent(byId.get(g.appid)),percent(g)]);
     box.replaceChildren(rows.length?tbl([L('Игра'),t("You","Ты","Ти"),t("Friend","Друг","Друг")],rows):none());
   }),dim(t("Paste a friend’s SteamFarmer library export.","Вставь CSV библиотеки друга из SteamFarmer.","Встав CSV бібліотеки друга зі SteamFarmer.")),area,btn(choose(),()=>{
     const rows=[];
     for(const line of area.value.split(/\r?\n/)){
       const f=line.split(';').slice(-6),g=byId.get(Number(f[0]));
       if(g?.ach?.total&&Number(f[5])>0&&f[4]!==""&&Number(f[4])>=0&&Number(f[4])<=Number(f[5]))rows.push([g.name,percent(g),Math.round(Number(f[4])/Number(f[5])*100)+'%']);
     }
     box.replaceChildren(rows.length?tbl([L('Игра'),t("You","Ты","Ти"),t("Friend","Друг","Друг")],rows):none());
   }),box);
 }
 function calendar9(){
   const items=(wishes?.items||[]).filter(g=>g.soon||g.saleEnd*1000>Date.now()).map(g=>[g.soon?g.released:g.saleEnd,g.name,g.soon?L('Скоро выйдут'):L('Со скидкой'),g.appid,g.soon?release(g):date(g.saleEnd*1000)]).sort((a,b)=>(a[0]||Infinity)-(b[0]||Infinity));
   const awards=Object.entries(D.awards||{}).flatMap(([id,a])=>a.filter(x=>x.date&&x.done).map(x=>[date(x.date*1000),gameName(id),x.name,x.date])).sort((a,b)=>b[3]-a[3]);
   $('calendar9').replaceChildren(block(title(L('Желаемое')),items.length?tbl(['',L('Игра'),''],items.map(([d,name,v,id,display])=>[display,btn(name,()=>storePage(id),'link9'),v])):none()),block(title(L('Достижения')),awards.length?tbl(['',L('Игра'),L('Достижения')],awards.slice(0,250).map(row=>row.slice(0,3))):dim(t("Check rarity in game details to populate the calendar.","Загрузи редкость в карточке игры для заполнения календаря.","Завантаж рідкість у картці гри для заповнення календаря."))));
 }
 function settings(){
   const range=el('input',{type:'range',min:65,max:100,value:P.opacity||100});
   range.onchange=()=>{P.opacity=Number(range.value);persist(false);};
   const diag=btn(t("Diagnostics","Диагностика","Діагностика"),async()=>{
     const info=await act('report');
     dialog(diag.textContent,text(typeof info==='string'?info:'Demo'),dim(t("Review the draft on GitHub before submitting. No logs or account names are added.","Перед отправкой проверь черновик на GitHub. Логи и имена исключены.","Перед надсиланням перевір чернетку на GitHub. Журнали та імена виключено.")),btn('GitHub ↗',()=>act('report',{send:true})));
   });
   const rollback=btn(t("Previous 9.x MSI","Предыдущая MSI 9.x","Попередня MSI 9.x"),()=>api('rollback'));
   const local=btn("MSI 9.0.0…",async()=>{
     const loaded=await act('localRollback');
     if(loaded===true){await api('state');$('updateInstall').scrollIntoView({block:'center'});}
     if(loaded===false)toast(t("Select the original 9.0.0 Preview installer","Нужен исходный установщик 9.0.0 Preview","Вибери оригінальний інсталятор 9.0.0 Preview"));
   });
   $('settings9').replaceChildren(block(bar(title('SteamFarmer 9'),btn(t("Customize","Настроить","Налаштувати"),customize),diag,rollback,local),
     bar(tick(t("Accent from cover","Акцент из обложки","Акцент з обкладинки"),P.dynamic,on=>{P.dynamic=on;lastColors='';persist();}),dim(t("Opacity","Непрозрачность","Непрозорість")),range),
     dim(t("Updates are verified before installation. Back up your settings before rolling back.","Обновления проверяются перед установкой. Перед откатом сохрани резервную копию.","Оновлення перевіряються перед встановленням. Перед відкатом збережи резервну копію."))));
 }
 return {release,draw,match,card,dealNotes,price,onDeals:w=>{wishes=w;},deals:dealsView,get revision(){return rev;}};
})();
