const STEAM_OPENID = 'https://steamcommunity.com/openid/login';
const textEncoder = new TextEncoder();

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unbase64url(value) {
  const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}

async function sign(value, secret) {
  const key = await crypto.subtle.importKey('raw', textEncoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return base64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, textEncoder.encode(value))));
}

async function token(payload, secret) {
  const body = base64url(textEncoder.encode(JSON.stringify(payload)));
  return `${body}.${await sign(body, secret)}`;
}

async function untoken(value, secret) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) return null;
  const [body, mac] = value.split('.');
  if (await sign(body, secret) !== mac) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(unbase64url(body)));
    return data.exp > Date.now() && /^7656119\d{10}$/.test(data.steamid || '') ? data : null;
  } catch { return null; }
}

function json(data, status = 200, origin = '') {
  return new Response(status === 204 ? null : JSON.stringify(data), {status, headers: {
    'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    ...(origin ? {'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, OPTIONS', Vary: 'Origin'} : {})
  }});
}

function cleanText(html) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ').trim();
}

export function parseBadgeRows(html, steamid) {
  const parts = html.split(/(<div[^>]+class=["'][^"']*\bbadge_row\b[^"']*["'][^>]*>)/i);
  const found = [];
  for (let index = 1; index < parts.length; index += 2) {
    const id = parts[index].match(/\bid=["']badge_gamebadge_(\d+)_\d+_(\d+)["']/i);
    if (!id || id[2] !== '0') continue;
    const appid = id[1];
    const snippet = (parts[index] + (parts[index + 1] || '')).slice(0, 32000);
    const title = cleanText(snippet.match(/<div[^>]+class=["'][^"']*\bbadge_title\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '').replace(/\s*View details$/i, '');
    if (!title || title.length > 120 || /\b(?:Summer|Winter) (?:Sale|Collection)\b/i.test(title) || title === 'The Debut Collection') continue;
    const level = Number(snippet.match(/\bLevel\s+(\d+)\b/i)?.[1] || 0);
    const owned = Number(snippet.match(/(\d+)\s+of\s+(\d+)\s+cards?/i)?.[1] || 0);
    const total = Number(snippet.match(/(\d+)\s+of\s+(\d+)\s+cards?/i)?.[2] || 0);
    found.push({appid, title, level, owned, total, badgeUrl:`https://steamcommunity.com/profiles/${steamid}/gamecards/${appid}/`});
  }
  return [...new Map(found.map(row => [row.appid, row])).values()];
}

export function parseAccountProgress(html) {
  const level = Number(html.match(/class=["'][^"']*\bfriendPlayerLevelNum\b[^"']*["'][^>]*>\s*(\d+)/i)?.[1]);
  const xp = Number(html.match(/class=["'][^"']*\bprofile_xp_block_xp\b[^"']*["'][^>]*>\s*XP\s*([\d,]+)/i)?.[1]?.replaceAll(',', ''));
  return {steamLevel:Number.isInteger(level) && level >= 0 ? level : null,
    steamXp:Number.isInteger(xp) && xp >= 0 ? xp : null};
}

async function badgeRows(steamid) {
  const url = `https://steamcommunity.com/profiles/${steamid}/badges/?l=english`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(url, {headers:{'User-Agent':'Mozilla/5.0 SteamBadgeCompanion/1.0'}, redirect:'follow'});
    if (!response.ok) continue;
    const finalUrl = new URL(response.url);
    const html = await response.text();
    if (finalUrl.origin !== 'https://steamcommunity.com' || !/\/(?:profiles\/\d+|id\/[^/]+)\/badges\/?$/.test(finalUrl.pathname) || /<title>\s*Steam Community :: Sign In\s*<\/title>/i.test(html)) continue;
    return {badges:parseBadgeRows(html, steamid), ...parseAccountProgress(html), sourceUrl:url, profileBase:finalUrl.origin + finalUrl.pathname.replace(/\/badges\/?$/, '')};
  }
  throw new Error('Steam badge page was unavailable');
}

export function parseGamecard(html, appid) {
  const title = cleanText(html.match(/<title>\s*Steam Community :: Steam Badges :: ([^<]+)<\/title>/i)?.[1] || '');
  const progressTotal = Number(html.match(/\b\d+\s+of\s+(\d+)\s+cards collected/i)?.[1] || 0);
  const cardSlots = [...html.matchAll(/class=["'][^"']*\bbadge_card_set_card\b[^"']*["']/gi)].length;
  const total = progressTotal || cardSlots;
  return {appid,title:title || `Game ${appid}`,level:0,owned:0,total};
}

async function cardDetailRows(profileBase, appids) {
  const rows = new Array(appids.length);
  let next = 0;
  await Promise.all(Array.from({length:Math.min(1,appids.length)},async () => {
    while (next < appids.length) {
      const index = next++;
      const appid = appids[index];
      rows[index] = {appid,title:`Game ${appid}`,level:0,owned:0,total:0};
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetch(`${profileBase}/gamecards/${appid}/?l=english`);
          if (!response.ok) continue;
          const detail = parseGamecard(await response.text(), appid);
          if (detail.total) { rows[index] = detail; break; }
        } catch { /* Keep an unknown card count if Steam is unavailable. */ }
      }
    }
  }));
  return rows;
}

export function parseUsdCents(value) {
  const match = typeof value === 'string' && value.match(/^\$([\d,]+)\.(\d{2})$/);
  return match ? Number(match[1].replaceAll(',', '')) * 100 + Number(match[2]) : null;
}

export function buildCandidates(descriptions, listings, completed, steamid, assets = []) {
  const games = new Map();
  for (const badge of completed) {
    if (badge.level < 5) games.set(badge.appid, {appid:badge.appid,title:badge.title,level:badge.level,cardTotal:badge.total,knownTotal:badge.total > 0,owned:new Map()});
  }
  const assetCounts = new Map();
  for (const asset of assets) {
    const key = `${asset.classid}_${asset.instanceid}`;
    assetCounts.set(key, (assetCounts.get(key) || 0) + (Number(asset.amount) || 1));
  }
  for (const item of descriptions) {
    if (!item.tags?.some(tag => tag.internal_name === 'item_class_2') ||
        !item.tags.some(tag => tag.internal_name === 'cardborder_0')) continue;
    const game = item.tags.find(tag => tag.category === 'Game');
    const appid = game?.internal_name?.match(/^app_(\d+)$/)?.[1];
    if (!appid || !item.market_hash_name?.startsWith(`${appid}-`)) continue;
    const quantity = assets.length ? assetCounts.get(`${item.classid}_${item.instanceid}`) || 0 : 1;
    if (!quantity) continue;
    if (!games.has(appid)) games.set(appid, {appid, title:game.localized_tag_name || `Game ${appid}`, level:0,cardTotal:0,knownTotal:false,owned:new Map()});
    const owned = games.get(appid).owned;
    owned.set(item.market_hash_name, (owned.get(item.market_hash_name) || 0) + quantity);
  }
  const levels = new Map(completed.map(row => [row.appid, row.level]));
  const byGame = new Map();
  for (const item of listings) {
    const hash = item.strHash || item.asset_description?.market_hash_name;
    const appid = hash?.match(/^(\d+)-/)?.[1];
    if (!appid || !games.has(appid)) continue;
    if (!byGame.has(appid)) byGame.set(appid, new Map());
    byGame.get(appid).set(hash, item);
  }
  const candidates = [];
  for (const game of games.values()) {
    const level = levels.get(game.appid) ?? game.level;
    if (level >= 5) continue;
    const rows = [...(byGame.get(game.appid)?.values() || [])];
    const total = game.cardTotal || 0;
    const missingCards = rows.filter(row => !game.owned.has(row.strHash)).map(row => {
      const hash = row.strHash;
      return {name:hash.slice(game.appid.length + 1), priceCents:parseUsdCents(row.strMinSellSubtotal), marketUrl:`https://steamcommunity.com/market/listings/753/${encodeURIComponent(hash)}`};
    });
    const completeSet = game.knownTotal && total > 0 && rows.length === total && [...game.owned.keys()].every(hash => rows.some(row => row.strHash === hash));
    const nextComplete = completeSet && missingCards.every(card => card.priceCents !== null);
    const pricedMissing = missingCards.filter(card => card.priceCents !== null);
    const estimatedCostCents = rows.length && (pricedMissing.length || nextComplete) ? pricedMissing.reduce((sum, card) => sum + card.priceCents, 0) : null;
    const setsRemaining = 5 - level;
    const rowPrices = rows.map(row => parseUsdCents(row.strMinSellSubtotal));
    const maxComplete = completeSet && rowPrices.every(price => price !== null);
    const maxCostCents = rowPrices.some(price => price !== null) ?
      rows.reduce((sum, row, index) => sum + (rowPrices[index] === null ? 0 : Math.max(0, setsRemaining - (game.owned.get(row.strHash) || 0)) * rowPrices[index]), 0) : null;
    candidates.push({appid:game.appid,title:game.title,level,setsRemaining,owned:game.owned.size,total,missing:game.knownTotal ? Math.max(0,total-game.owned.size) : null,estimatedCostCents,nextComplete,maxCostCents,maxComplete,missingCards,badgeUrl:`https://steamcommunity.com/profiles/${steamid}/gamecards/${game.appid}/`});
  }
  return candidates.sort((a, b) => (a.estimatedCostCents ?? Infinity) - (b.estimatedCostCents ?? Infinity) || (a.missing ?? Infinity) - (b.missing ?? Infinity) || a.title.localeCompare(b.title));
}

async function inventoryCards(steamid) {
  const descriptions = new Map();
  const assets = [];
  let start = '';
  for (let page = 0; page < 5; page++) {
    const url = new URL(`https://steamcommunity.com/inventory/${steamid}/753/6`);
    url.searchParams.set('l', 'english');
    url.searchParams.set('count', '500');
    if (start) url.searchParams.set('start_assetid', start);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Steam inventory returned ${response.status}`);
    const data = await response.json();
    if (data.success !== 1 || !Array.isArray(data.descriptions)) throw new Error('Steam inventory is unavailable or private');
    for (const item of data.descriptions) descriptions.set(`${item.classid}_${item.instanceid}`, item);
    assets.push(...(data.assets || []));
    if (!data.more_items || !data.last_assetid) return {descriptions:[...descriptions.values()],assets,partial:false};
    start = data.last_assetid;
  }
  return {descriptions:[...descriptions.values()],assets,partial:true};
}

async function marketCards(appids) {
  if (!appids.length) return {listings:[],partial:false};
  const listings = [];
  let total = Infinity;
  for (let start = 0; start < Math.min(total, 5000); start += 100) {
    const query = {appid:753,start,count:100,sort:0,direction:0,
      filters:{Game:appids.map(appid => `app_${appid}`),item_class:['item_class_2'],cardborder:['cardborder_0']},
      accessoryFilters:{},price:{eCurrency:1}};
    const url = new URL('https://steamcommunity.com/market/actions');
    url.searchParams.set('q', 'Search');
    url.searchParams.set('qp', JSON.stringify([query]));
    let data;
    for (let attempt = 0; attempt < (start === 0 ? 3 : 1); attempt++) {
      const response = await fetch(url, {headers:{'x-valve-request-type':'queryAction'}});
      if (!response.ok) continue;
      data = await response.json();
      if (Array.isArray(data.data?.results) && Number.isInteger(data.data.total_count) && (start > 0 || data.data.total_count > 0)) break;
    }
    if (start === 0 && appids.length === 1 && Array.isArray(data?.data?.results) && data.data.total_count === 0)
      return {listings:[],partial:true};
    if (!Array.isArray(data?.data?.results) || !Number.isInteger(data.data.total_count) || (start === 0 && data.data.total_count === 0)) throw new Error('Steam Market prices are unavailable');
    total = data.data.total_count;
    listings.push(...data.data.results);
    if (!data.data.results.length) break;
  }
  return {listings,partial:listings.length < total};
}

export async function cheapestBadges(steamid, extraAppids = [], onlyAppids = []) {
  const [inventory, badges] = await Promise.all([inventoryCards(steamid),badgeRows(steamid)]);
  const inventoryAppids = inventory.descriptions.filter(item => item.tags?.some(tag => tag.internal_name === 'item_class_2') && item.tags.some(tag => tag.internal_name === 'cardborder_0')).flatMap(item => item.tags.filter(tag => tag.category === 'Game').map(tag => tag.internal_name?.match(/^app_(\d+)$/)?.[1]).filter(Boolean));
  const badgeMap = new Map(badges.badges.map(row => [row.appid,row]));
  const allAppids = [...new Set([...inventoryAppids,...badges.badges.filter(row => row.level < 5).map(row => row.appid),...extraAppids])];
  const only = new Set(onlyAppids);
  const appids = only.size ? allAppids.filter(appid => only.has(appid)) : allAppids;
  const detailIds = appids.filter(appid => {
    const badge = badgeMap.get(appid);
    return !badge || (badge.level < 5 && !badge.total);
  });
  const market = await marketCards(appids);
  // Keep each Worker request small; the dashboard retries the remainder in batches.
  for (const detail of await cardDetailRows(badges.profileBase,detailIds.slice(0,8))) {
    const badge = badgeMap.get(detail.appid);
    badgeMap.set(detail.appid,badge ? {...badge,total:badge.total || detail.total} : detail);
  }
  const candidates = buildCandidates(inventory.descriptions,market.listings,[...badgeMap.values()],steamid,inventory.assets);
  return {candidates:only.size ? candidates.filter(row => only.has(row.appid)) : candidates,
    steamLevel:badges.steamLevel,steamXp:badges.steamXp,
    currency:'USD',checkedAt:new Date().toISOString(),partial:inventory.partial || market.partial};
}

async function verifyOpenId(url, callbackUrl) {
  const params = new URLSearchParams(url.search);
  if (params.get('openid.mode') !== 'id_res' || params.get('openid.ns') !== 'http://specs.openid.net/auth/2.0') return null;
  if (params.get('openid.op_endpoint') !== STEAM_OPENID || params.get('openid.return_to') !== callbackUrl) return null;
  const claimed = params.get('openid.claimed_id');
  const identity = params.get('openid.identity');
  const match = claimed?.match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(7656119\d{10})$/);
  if (!match || claimed !== identity) return null;
  params.set('openid.mode', 'check_authentication');
  const response = await fetch(STEAM_OPENID, {method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body:params.toString()});
  if (!response.ok || !/^is_valid:true$/m.test(await response.text())) return null;
  return match[1];
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = new URL(env.FRONTEND_URL).origin;
    const cors = request.headers.get('Origin') === origin ? origin : '';
    if (request.method === 'OPTIONS') return cors ? json({}, 204, cors) : new Response(null, {status:403});
    if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32) return json({error:'Backend is not configured.'}, 503, cors);

    if (url.pathname === '/auth/start') {
      const state = crypto.randomUUID();
      const callback = new URL('/auth/callback', url.origin);
      callback.searchParams.set('state', state);
      const steam = new URL(STEAM_OPENID);
      steam.searchParams.set('openid.ns', 'http://specs.openid.net/auth/2.0');
      steam.searchParams.set('openid.mode', 'checkid_setup');
      steam.searchParams.set('openid.return_to', callback.href);
      steam.searchParams.set('openid.realm', url.origin);
      steam.searchParams.set('openid.identity', 'http://specs.openid.net/auth/2.0/identifier_select');
      steam.searchParams.set('openid.claimed_id', 'http://specs.openid.net/auth/2.0/identifier_select');
      return new Response(null, {status:302, headers:{Location:steam.href, 'Set-Cookie':`badge_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/auth; Max-Age=600`, 'Cache-Control':'no-store'}});
    }

    if (url.pathname === '/auth/callback') {
      const state = url.searchParams.get('state');
      const cookie = request.headers.get('Cookie')?.match(/(?:^|;\s*)badge_state=([^;]+)/)?.[1];
      const frontend = new URL(env.FRONTEND_URL);
      const headers = {'Set-Cookie':'badge_state=; HttpOnly; Secure; SameSite=Lax; Path=/auth; Max-Age=0', 'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer'};
      if (!state || !cookie || state !== cookie) {frontend.hash='error=state'; return new Response(null,{status:302,headers:{...headers,Location:frontend.href}});}
      const callback = new URL('/auth/callback', url.origin);
      callback.searchParams.set('state', state);
      const steamid = await verifyOpenId(url, callback.href);
      if (!steamid) {frontend.hash='error=steam'; return new Response(null,{status:302,headers:{...headers,Location:frontend.href}});}
      frontend.hash = `session=${await token({steamid, exp:Date.now()+2*60*60*1000}, env.AUTH_SECRET)}`;
      return new Response(null,{status:302,headers:{...headers,Location:frontend.href}});
    }

    if (url.pathname === '/api/me' || url.pathname === '/api/badges' || url.pathname === '/api/cheapest') {
      const session = await untoken(request.headers.get('Authorization')?.replace(/^Bearer\s+/i, ''), env.AUTH_SECRET);
      if (!session) return json({error:'Please sign in through Steam.'},401,cors);
      const steamid = session.steamid;
      if (url.pathname === '/api/me') return json({steamid, profileUrl:`https://steamcommunity.com/profiles/${steamid}/`, badgesUrl:`https://steamcommunity.com/profiles/${steamid}/badges/`},200,cors);
      if (url.pathname === '/api/cheapest') {
        const extraAppids = [...new Set((url.searchParams.get('extra') || '').split(',').filter(appid => /^\d{1,10}$/.test(appid)))].slice(0,20);
        const onlyAppids = [...new Set((url.searchParams.get('only') || '').split(',').filter(appid => /^\d{1,10}$/.test(appid)))].slice(0,100);
        try {return json(await cheapestBadges(steamid,extraAppids,onlyAppids),200,cors);} catch (error) {return json({error:'Could not load public inventory or Steam Market prices. Check Steam inventory privacy and try again.'},502,cors);}
      }
      try {return json(await badgeRows(steamid),200,cors);} catch (error) {return json({badges:[], sourceUrl:`https://steamcommunity.com/profiles/${steamid}/badges/`, warning:'Steam badge data could not be loaded. Open the official badge page to view current progress.'},200,cors);}
    }
    return json({service:'Steam Badge Companion API', status:'ok'},200,cors);
  }
};
