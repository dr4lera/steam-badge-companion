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
  const rows = html.split(/<div[^>]+class=["'][^"']*\bbadge_row\b[^"']*["'][^>]*>/i).slice(1, 101);
  const found = [];
  for (const row of rows) {
    const snippet = row.slice(0, 16000);
    const appid = snippet.match(/(?:href=["'][^"']*\/gamecards\/|data-appid=["'])(\d+)/i)?.[1];
    const title = cleanText(snippet.match(/<div[^>]+class=["'][^"']*\bbadge_title\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1] || '');
    if (!appid || !title || title.length > 120) continue;
    const level = Number(snippet.match(/\bLevel\s+(\d+)\b/i)?.[1] || 0);
    const owned = Number(snippet.match(/(\d+)\s+of\s+(\d+)\s+cards?/i)?.[1] || 0);
    const total = Number(snippet.match(/(\d+)\s+of\s+(\d+)\s+cards?/i)?.[2] || 0);
    found.push({appid, title, level, owned, total, badgeUrl:`https://steamcommunity.com/profiles/${steamid}/gamecards/${appid}/`});
  }
  return [...new Map(found.map(row => [row.appid, row])).values()];
}

async function badgeRows(steamid) {
  const url = `https://steamcommunity.com/profiles/${steamid}/badges/?l=english`;
  const response = await fetch(url, {headers:{'User-Agent':'Mozilla/5.0 SteamBadgeCompanion/1.0'}, redirect:'follow'});
  if (!response.ok) throw new Error(`Steam badge page returned ${response.status}`);
  const html = await response.text();
  return {badges:parseBadgeRows(html, steamid), sourceUrl:url};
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

    if (url.pathname === '/api/me' || url.pathname === '/api/badges') {
      const session = await untoken(request.headers.get('Authorization')?.replace(/^Bearer\s+/i, ''), env.AUTH_SECRET);
      if (!session) return json({error:'Please sign in through Steam.'},401,cors);
      const steamid = session.steamid;
      if (url.pathname === '/api/me') return json({steamid, profileUrl:`https://steamcommunity.com/profiles/${steamid}/`, badgesUrl:`https://steamcommunity.com/profiles/${steamid}/badges/`},200,cors);
      try {return json(await badgeRows(steamid),200,cors);} catch (error) {return json({badges:[], sourceUrl:`https://steamcommunity.com/profiles/${steamid}/badges/`, warning:'Steam badge data could not be loaded. Open the official badge page to view current progress.'},200,cors);}
    }
    return json({service:'Steam Badge Companion API', status:'ok'},200,cors);
  }
};
