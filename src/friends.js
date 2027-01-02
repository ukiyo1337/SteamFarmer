'use strict';
// Друзья в игре. Steam сам присылает статусы друзей, пока мы в сети.
const FRIEND = 3;   // EFriendRelationship.Friend

function friendsInGame(client) {
  const ids = Object.entries(client.myFriends || {}).filter(([, relation]) => relation === FRIEND).map(([id]) => id);
  let online = 0;
  const playing = [];
  for (const id of ids) {
    const user = client.users?.[id];
    if (!user) continue;
    if (user.persona_state > 0) online++;
    const appid = Number(user.gameid);
    // Идентификаторы сторонних игр не помещаются в обычный AppID: показываем только название.
    const known = Number.isInteger(appid) && appid > 0 && appid < 2 ** 32;
    if (!known && !user.game_name) continue;
    playing.push({
      id, name: user.player_name || id, avatar: user.avatar_url_medium || user.avatar_url_full || '',
      appid: known ? appid : 0, game: user.game_name || '',
    });
  }
  return { ids, total: ids.length, online, playing };
}

async function sharedLibrary(client,id,library,progress){
  if(!/^\d{17}$/.test(id)||client.myFriends?.[id]!==FRIEND||!client.steamID)throw Error('friend');
  const {apps}=await client.getUserOwnedApps(id,{includeAppInfo:false,includePlayedFreeGames:true,skipUnvettedApps:false});
  if(client.myFriends?.[id]!==FRIEND||!apps?.length)return null;
  const games=apps.filter(a=>library.has(a.appid)).map(a=>({appid:a.appid,minutes:a.playtime_forever||0}));
  if(progress){
    const ids=games.map(g=>g.appid);
    for(let i=0;i<ids.length;i+=100){
      if(client.myFriends?.[id]!==FRIEND||!client.steamID)return null;
      const result=await progress(client,ids.slice(i,i+100),id);
      for(const g of games.slice(i,i+100))if(result.get(g.appid)?.total)g.ach=result.get(g.appid);
    }
  }
  return games;
}
module.exports = { friendsInGame,sharedLibrary };
