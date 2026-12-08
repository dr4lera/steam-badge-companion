import assert from 'node:assert/strict';
import worker, {parseBadgeRows,parseAccountProgress,parseGamecard,parseUsdCents,buildCandidates} from './dist/server/index.js';

const id='76561198071647516';
const html=`<div id="badge_gamebadge_620_1_0" class="badge_row"><a href="/profiles/${id}/gamecards/620/"></a><div class="badge_title">Portal 2 <span>View details</span></div><div>Level 2</div><div>3 of 8 cards</div></div>`;
assert.deepEqual(parseBadgeRows(html,id),[{appid:'620',title:'Portal 2',level:2,owned:3,total:8,badgeUrl:`https://steamcommunity.com/profiles/${id}/gamecards/620/`}]);
const zeroCardHtml=`<div id="badge_gamebadge_10_1_0" class="badge_row"><div class="badge_title">Example Game</div><div>0 of 3 cards collected for next level</div><div>Level 1, 100 XP</div></div>`;
assert.equal(parseBadgeRows(zeroCardHtml,id)[0].level,1);
assert.equal(parseBadgeRows(Array.from({length:120},(_,n)=>`<div id="badge_gamebadge_${n+100}_1_0" class="badge_row"><div class="badge_title">Game ${n}</div><div>0 of 3 cards collected</div></div>`).join(''),id).length,120);
assert.equal(parseBadgeRows(`<div id="badge_gamebadge_10_1_1" class="badge_row"><div class="badge_title">Foil</div></div>`,id).length,0);
assert.deepEqual(parseAccountProgress('<span class="profile_xp_block_level">Level <span class="friendPlayerLevelNum">83</span></span><span class="profile_xp_block_xp">XP 38,837</span>'),{steamLevel:83,steamXp:38837});
assert.deepEqual(parseAccountProgress('<main>XP 100 from a badge</main>'),{steamLevel:null,steamXp:null});
assert.deepEqual(parseGamecard('<title>Steam Community :: Steam Badges :: Batman</title><p>0 of 5 cards collected</p>','35140'),{appid:'35140',title:'Batman',level:0,owned:0,total:5});
assert.equal(parseGamecard('<title>Steam Community :: Steam Badges :: God of War</title><div class="badge_card_set_cards"><div class="badge_card_set_card unowned"></div><div class="badge_card_set_card unowned"></div></div>','1593500').total,2);
const env={AUTH_SECRET:'a'.repeat(64),FRONTEND_URL:'https://dr4lera.github.io/steam-badge-companion/'};
const start=await worker.fetch(new Request('https://api.example/auth/start'),env);
assert.equal(start.status,302);
assert.equal(new URL(start.headers.get('location')).hostname,'steamcommunity.com');
assert.equal(new URL(start.headers.get('location')).searchParams.get('openid.realm'),'https://api.example');
const unauthorized=await worker.fetch(new Request('https://api.example/api/me',{headers:{Origin:'https://dr4lera.github.io'}}),env);
assert.equal(unauthorized.status,401);
assert.equal(unauthorized.headers.get('Access-Control-Allow-Origin'),'https://dr4lera.github.io');
const preflight=await worker.fetch(new Request('https://api.example/api/me',{method:'OPTIONS',headers:{Origin:'https://dr4lera.github.io','Access-Control-Request-Method':'GET'}}),env);
assert.equal(preflight.status,204);
assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),'https://dr4lera.github.io');
assert.equal(parseUsdCents('$1.05'),105);
assert.equal(parseUsdCents('unavailable'),null);
const tag = (name,value,label='') => ({category:name,internal_name:value,localized_tag_name:label});
const inventory = [
  {classid:'100',instanceid:'0',market_hash_name:'10-Alpha',tags:[tag('Game','app_10','Example Game'),tag('item_class','item_class_2'),tag('cardborder','cardborder_0')]},
  {market_hash_name:'20-Foil',tags:[tag('Game','app_20','Foil Game'),tag('item_class','item_class_2'),tag('cardborder','cardborder_1')]}
];
const listings = [
  {strHash:'10-Alpha',strMinSellSubtotal:'$0.05'},
  {strHash:'10-Beta',strMinSellSubtotal:'$0.06'},
  {strHash:'10-Gamma',strMinSellSubtotal:'$0.07'}
];
const known = [{appid:'10',title:'Example Game',level:0,owned:1,total:3}];
const ranked = buildCandidates(inventory,listings,known,id);
assert.equal(ranked.length,1);
assert.equal(ranked[0].estimatedCostCents,13);
assert.equal(ranked[0].maxCostCents,85);
assert.deepEqual(ranked[0].missingCards.map(card => card.name),['Beta','Gamma']);
assert.equal(buildCandidates(inventory,listings,[{...known[0],level:2}],id)[0].maxCostCents,49);
const zeroOwned = [{appid:'10',title:'Example Game',level:1,owned:0,total:3}];
assert.equal(buildCandidates([],listings,zeroOwned,id)[0].estimatedCostCents,18);
assert.equal(buildCandidates([],listings,zeroOwned,id)[0].maxCostCents,72);
assert.equal(buildCandidates([],listings,[{...zeroOwned[0],level:0}],id)[0].maxCostCents,90);
assert.equal(buildCandidates([],listings.slice(0,2),zeroOwned,id)[0].maxCostCents,44);
assert.equal(buildCandidates([],listings.slice(0,2),zeroOwned,id)[0].maxComplete,false);
assert.equal(buildCandidates([],listings.slice(0,2),zeroOwned,id)[0].missing,3);
assert.equal(buildCandidates([],listings,[parseGamecard('<title>Steam Community :: Steam Badges :: Example Game</title>0 of 3 cards collected','10')],id)[0].maxCostCents,90);
assert.equal(buildCandidates([],listings,[parseGamecard('<title>Steam Community :: Steam Badges :: Example Game</title>','10')],id)[0].maxCostCents,90);
assert.equal(buildCandidates([],listings,[parseGamecard('<title>Steam Community :: Steam Badges :: Example Game</title>','10')],id)[0].maxComplete,false);
assert.equal(buildCandidates(inventory,listings,[],id)[0].maxCostCents,85);
assert.equal(buildCandidates(inventory,listings,[],id)[0].maxComplete,false);
assert.equal(buildCandidates(inventory,listings,[],id)[0].missing,null);
assert.equal(buildCandidates(inventory,listings,known,id,[
  {classid:'100',instanceid:'0',amount:'1'},
  {classid:'100',instanceid:'0',amount:'1'},
  {classid:'100',instanceid:'0',amount:'1'}
])[0].maxCostCents,75);
assert.equal(buildCandidates(inventory,listings,[{appid:'10',level:5}],id).length,0);
console.log('Worker parser, sign-in redirect, and API access checks passed.');
