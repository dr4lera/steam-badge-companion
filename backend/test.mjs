import assert from 'node:assert/strict';
import worker, {parseBadgeRows} from './dist/server/index.js';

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
console.log('Worker parser, sign-in redirect, and API access checks passed.');
