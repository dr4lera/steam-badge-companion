import assert from 'node:assert/strict';
import worker, {parseBadgeRows,parseUsdCents,buildCandidates} from './dist/server/index.js';

const id='76561198071647516';
const html=`<div class="badge_row"><a href="/profiles/${id}/gamecards/620/"><div class="badge_title">Portal 2</div></a><div>Level 2</div><div>3 of 8 cards</div></div>`;
assert.deepEqual(parseBadgeRows(html,id),[{appid:'620',title:'Portal 2',level:2,owned:3,total:8,badgeUrl:`https://steamcommunity.com/profiles/${id}/gamecards/620/`}]);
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
const ranked = buildCandidates(inventory,listings,[],id);
assert.equal(ranked.length,1);
assert.equal(ranked[0].estimatedCostCents,13);
assert.equal(ranked[0].maxCostCents,85);
assert.deepEqual(ranked[0].missingCards.map(card => card.name),['Beta','Gamma']);
assert.equal(buildCandidates(inventory,listings,[{appid:'10',level:2}],id)[0].maxCostCents,49);
assert.equal(buildCandidates(inventory,listings,[],id,[
  {classid:'100',instanceid:'0',amount:'1'},
  {classid:'100',instanceid:'0',amount:'1'},
  {classid:'100',instanceid:'0',amount:'1'}
])[0].maxCostCents,75);
assert.equal(buildCandidates(inventory,listings,[{appid:'10',level:5}],id).length,0);
console.log('Worker parser, sign-in redirect, and API access checks passed.');
