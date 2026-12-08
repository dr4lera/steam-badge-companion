const API = 'https://steam-badge-companion-api.sunlitchub7.chatgpt.site';
const $ = id => document.getElementById(id);
const usd = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD'});
let session = sessionStorage.getItem('badge_companion_session') || '';
let account = null;
let candidates = [];
let refreshing = false;
let lastSync = 0;

function money(cents) { return Number.isInteger(cents) ? usd.format(cents / 100) : 'Price unavailable'; }
function notice(message) { $('notice').textContent = message; $('notice').hidden = !message; }
function safeSteamUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'steamcommunity.com' ? url.href : '#'; }
  catch { return '#'; }
}
function marketUrl(appid) {
  const url = new URL('https://steamcommunity.com/market/search');
  url.searchParams.set('appid','753');
  url.searchParams.set('category_Game','app_' + appid);
  url.searchParams.set('category_item_class','item_class_2');
  url.searchParams.set('category_cardborder','cardborder_0');
  return url.href;
}
function stateKey() { return 'badge_companion_' + (account?.steamid || 'guest'); }
function savedState() { try { return JSON.parse(localStorage.getItem(stateKey())) || {}; } catch { return {}; } }
function saveState(change) { localStorage.setItem(stateKey(),JSON.stringify({...savedState(),...change})); }
async function api(path) {
  const response = await fetch(API + path,{headers:{Authorization:'Bearer ' + session}});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed (' + response.status + ')');
  return data;
}
function allBadges() {
  const manual = (savedState().manual || []).map(row => ({...row,manual:true,level:0,owned:0,total:0,missing:0,estimatedCostCents:null,maxCostCents:null,missingCards:[],badgeUrl:'https://steamcommunity.com/profiles/' + account.steamid + '/gamecards/' + row.appid + '/'}));
  const names = new Map(manual.map(row => [String(row.appid),row.title]));
  return [...new Map([...manual,...candidates.map(row => ({...row,title:names.get(String(row.appid)) || row.title}))].map(row => [String(row.appid),row])).values()];
}
function link(label,url,cls) {
  const element = document.createElement('a');
  element.textContent = label;
  element.href = safeSteamUrl(url);
  element.target = '_blank';
  element.rel = 'noopener noreferrer';
  if (cls) element.className = cls;
  return element;
}
function renderBadges() {
  const root = $('badge-list');
  root.replaceChildren();
  if (!account) { root.innerHTML = '<div class="empty">Sign in through Steam to find the cheapest sets.</div>'; return; }
  const search = $('search').value.trim().toLowerCase();
  const rows = allBadges().filter(row => row.title.toLowerCase().includes(search));
  const sort = $('sort').value;
  rows.sort((a,b) => sort === 'name' ? a.title.localeCompare(b.title) :
    sort === 'max' ? (a.maxCostCents ?? Infinity) - (b.maxCostCents ?? Infinity) || a.title.localeCompare(b.title) :
    sort === 'missing' ? (a.missing ?? Infinity) - (b.missing ?? Infinity) || (a.estimatedCostCents ?? Infinity) - (b.estimatedCostCents ?? Infinity) :
    (a.estimatedCostCents ?? Infinity) - (b.estimatedCostCents ?? Infinity) || (a.missing ?? Infinity) - (b.missing ?? Infinity) || a.title.localeCompare(b.title));
  if (!rows.length) { root.innerHTML = '<div class="empty">No matching card sets found. Check your Steam inventory privacy or add a game below.</div>'; return; }
  for (const row of rows) {
    const card = document.createElement('article'); card.className = 'badge-row';
    const symbol = document.createElement('div'); symbol.className = 'badge-symbol'; symbol.textContent = row.estimatedCostCents === 0 ? '✓' : '◆';
    const info = document.createElement('div');
    const title = document.createElement('h3'); title.textContent = row.title;
    const subtitle = document.createElement('p');
    subtitle.textContent = row.manual ? 'Added by you · estimate unavailable' :
      'Level ' + row.level + '/5 · ' + (row.total ? row.owned + ' of ' + row.total + ' cards · ' + row.missing + ' missing' : 'Card count unavailable');
    info.append(title,subtitle);
    if (!row.manual) {
      const max = document.createElement('p'); max.className = 'badge-max';
      max.textContent = 'Max to level 5: ' + money(row.maxCostCents);
      info.append(max);
    }
    const actions = document.createElement('div'); actions.className = 'badge-row-actions';
    const price = document.createElement('strong'); price.className = 'badge-price';
    price.textContent = row.estimatedCostCents === 0 ? 'Ready to craft' : money(row.estimatedCostCents);
    actions.append(price,link('Badge details',row.badgeUrl));
    actions.append(link(row.estimatedCostCents === 0 ? 'Craft on Steam' : 'Browse cards on Steam',row.estimatedCostCents === 0 ? row.badgeUrl : marketUrl(row.appid),'button button-small button-outline'));
    card.append(symbol,info,actions);
    if (row.missingCards?.length) {
      const details = document.createElement('details'); details.className = 'missing-list';
      const summary = document.createElement('summary'); summary.textContent = 'Show ' + row.missingCards.length + ' missing cards';
      const list = document.createElement('ul');
      for (const item of row.missingCards) {
        const li = document.createElement('li');
        const name = document.createElement('span'); name.textContent = item.name;
        const cost = document.createElement('span'); cost.textContent = money(item.priceCents);
        li.append(name,cost,link('Buy on Steam',item.marketUrl));
        list.append(li);
      }
      details.append(summary,list); card.append(details);
    }
    root.append(card);
  }
}
function renderSeasonal() {
  const state = savedState();
  for (const id of ['points-current','points-target','sale-current','sale-target']) if (state[id] !== undefined) $(id).value = state[id];
  updateSeasonal();
}
function updateSeasonal() {
  const level = Math.max(0,Math.min(40,Number($('points-current').value) || 0));
  const target = Math.max(0,Math.min(40,Number($('points-target').value) || 0));
  const crafted = Math.max(0,Math.min(999,Number($('sale-current').value) || 0));
  const goal = Math.max(1,Math.min(999,Number($('sale-target').value) || 1));
  $('points-summary').textContent = level + ' of ' + target + ' levels';
  $('sale-summary').textContent = crafted + ' of ' + goal + ' sets';
  $('points-meter').style.width = (target ? Math.min(100,level / target * 100) : 0) + '%';
  $('sale-meter').style.width = Math.min(100,crafted / goal * 100) + '%';
  if (account) saveState({'points-current':level,'points-target':target,'sale-current':crafted,'sale-target':goal});
}
function renderAccount() {
  $('welcome').textContent = 'Your cheapest card sets';
  $('auth-actions').replaceChildren(link('Open my Steam profile',account.profileUrl,'button button-primary'));
  const header = $('header-account'); header.replaceChildren();
  header.append(link('Steam ID ' + account.steamid.slice(-4),account.profileUrl,'button button-small button-outline'));
  const out = document.createElement('button'); out.className = 'sign-out'; out.textContent = 'Sign out';
  out.onclick = () => {sessionStorage.removeItem('badge_companion_session');location.reload();};
  header.append(out);
  $('steam-badges').href = account.badgesUrl;
  $('sale-link').href = account.badgesUrl;
  $('refresh').hidden = false;
}
async function loadCore() {
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.has('session')) { session = hash.get('session'); sessionStorage.setItem('badge_companion_session',session); history.replaceState(null,'',location.pathname + location.search); }
  if (hash.has('error')) { notice('Steam sign-in could not be verified. Please try again.'); history.replaceState(null,'',location.pathname + location.search); }
  $('sign-in').href = API + '/auth/start';
  if (!session) { renderSeasonal(); return; }
  try {
    account = await api('/api/me'); renderAccount(); renderSeasonal();
    $('sync-label').textContent = 'Checking your cards and prices…';
    const extra = (savedState().manual || []).map(row => row.appid).filter(appid => /^\d{1,10}$/.test(appid)).slice(0,20);
    const data = await api('/api/cheapest' + (extra.length ? '?extra=' + extra.join(',') : ''));
    lastSync = Date.now();
    candidates = data.candidates || [];
    $('badge-count').textContent = candidates.length;
    const priced = candidates.filter(row => row.estimatedCostCents !== null);
    const knownCards = candidates.filter(row => row.missing !== null);
    $('missing-count').textContent = (knownCards.length === candidates.length && !data.partial ? '' : '≥') + knownCards.reduce((sum,row) => sum + row.missing,0);
    $('missing-caption').textContent = knownCards.length === candidates.length && !data.partial ? 'Across unfinished card sets' : 'Known card counts; some unavailable';
    $('lowest-estimate').textContent = priced.length ? money(Math.min(...priced.map(row => row.estimatedCostCents))) : '—';
    const maxPriced = candidates.filter(row => row.maxCostCents !== null);
    const maxSubtotal = maxPriced.reduce((sum,row) => sum + row.maxCostCents,0);
    const complete = maxPriced.length === candidates.length && !data.partial;
    $('max-all-estimate').textContent = maxPriced.length ? (complete ? '' : '≥') + money(maxSubtotal) : '—';
    $('max-all-caption').textContent = complete ? 'All ' + candidates.length + ' sets priced to level 5' :
      maxPriced.length + ' of ' + candidates.length + ' sets priced · minimum cost';
    $('sync-label').textContent = 'Steam Market estimates · USD';
    if (data.partial) notice('Steam limited this scan. Some sets may be missing; try again later.');
    renderBadges();
  } catch (error) {
    if (/sign in/i.test(error.message)) {sessionStorage.removeItem('badge_companion_session');session = '';account = null;}
    notice(error.message); $('sync-label').textContent = 'Could not estimate'; renderBadges();
  }
}
async function load() {
  if (refreshing) return;
  refreshing = true;
  $('refresh').disabled = true;
  try { await loadCore(); }
  finally { refreshing = false; $('refresh').disabled = false; }
}
$('refresh').addEventListener('click',load);
function refreshOnReturn() {
  if (!document.hidden && session && Date.now() - lastSync > 180000) load();
}
document.addEventListener('visibilitychange',refreshOnReturn);
window.addEventListener('focus',refreshOnReturn);
$('search').addEventListener('input',renderBadges);
$('sort').addEventListener('change',renderBadges);
for (const id of ['points-current','points-target','sale-current','sale-target']) $(id).addEventListener('change',updateSeasonal);
$('add-form').addEventListener('submit',event => {
  event.preventDefault();
  if (!account) {notice('Sign in through Steam before adding a badge.');return;}
  const title = $('game-name').value.trim(), appid = $('app-id').value.trim();
  if (!title || !/^\d{1,10}$/.test(appid)) return;
  const manual = [...(savedState().manual || []).filter(row => row.appid !== appid),{title,appid}];
  saveState({manual}); $('add-form').reset(); renderBadges(); load();
});
load();
