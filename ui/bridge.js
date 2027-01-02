'use strict';
(() => {
  if(window.farmer)return;
  const web=window.chrome?.webview, callbacks=new Set(), pending=new Map();
  let seq=0,demo=null;
  function request(name,body,revision){
    if(!web)return Promise.resolve(null);
    return new Promise(resolve=>{
      const id=++seq;
      pending.set(id,resolve);
      web.postMessage(JSON.stringify({id,name,body,seq:revision}));
    });
  }
  web?.addEventListener('message',e=>{
    if(e.data.changed){if(!demo)for(const cb of callbacks)cb();return;}
    const {id,value,error}=e.data;
    const callback=pending.get(id);pending.delete(id);
    if(error)window.dispatchEvent(new CustomEvent('sf-error',{detail:error}));
    callback?.(value??null);
  });
  window.farmer={onChange:fn=>callbacks.add(fn),action(name,body,rev){
    if(name==='preview'){for(const cb of pending.values())cb(null);pending.clear();demo=window.makeSample(body);return demo.action('state');}
    if(demo && !['full','saveImage','copyImage','quit'].includes(name))return demo.action(name,body);
    return request(name,body,rev);
  }};
})();
