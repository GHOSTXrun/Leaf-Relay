import fs from 'node:fs';
const root = new URL('../',import.meta.url);
const source = f => fs.readFileSync(new URL(f,root),'utf8');
const configuredMint = JSON.parse(source('wrangler.jsonc')).vars?.PUMPFUN_MINT || '';
const types = {html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',webp:'image/webp',jpg:'image/jpeg',svg:'image/svg+xml',woff2:'font/woff2'};
const assets={};
function addDirectory(path='') {
  for(const entry of fs.readdirSync(new URL('public/'+path,root),{withFileTypes:true})) {
    const name=path+entry.name;
    if(entry.isDirectory()){addDirectory(name+'/');continue;}
    const ext=name.split('.').pop(),binary=['woff2','webp','jpg'].includes(ext);
    assets[name==='index.html'?'/':'/'+name]=[types[ext],binary,fs.readFileSync(new URL('public/'+name,root)).toString(binary?'base64':'utf8')];
  }
}
addDirectory();
let files = source('public/physics.js').replaceAll('export ','')+'\n'+source('src/api.mjs').replace(/^import .+?;\n/,'').replace('export async function api','async function api');
files += '\n'+source('src/market.mjs').replaceAll('export async function ','async function ');
const handler = `
export default { async fetch(request, env) {
  const path = new URL(request.url).pathname;
  const mint = env.PUMPFUN_MINT || CONFIGURED_MINT;
  const marketEnv = {PUMPFUN_MINT:mint,BIRDEYE_API_KEY:env.BIRDEYE_API_KEY};
  try {
    if (path === '/api/project' && request.method === 'GET') {
      return response({mint: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint) ? mint : null});
    }
    if (path === '/api/market' && request.method === 'GET') return response(await marketSnapshot(marketEnv));
    if (path === '/api/holders' && request.method === 'GET') {
      const offset = Number(new URL(request.url).searchParams.get('offset')||0);
      const page = await holderSnapshot(marketEnv,undefined,undefined,offset);
      return response(page,page.status==='invalid-page'?400:200);
    }
    if (path.startsWith('/api/')) return await api(request,env.DB);
    if (!['GET','HEAD'].includes(request.method)) return new Response(null,{status:405});
    const params = new URL(request.url).searchParams;
    const home = path === '/' || path === '/index.html';
    const practice = path === '/relay' || (home && (params.has('flight') || params.has('invite')));
    const asset = ASSETS[practice ? '/' : home ? '/market.html' : path];
    if (!Array.isArray(asset)) return new Response('Not found',{status:404});
    let body = request.method==='HEAD' ? null : asset[1] ? Uint8Array.from(atob(asset[2]), c => c.charCodeAt(0)) : asset[2];
    if (body && (home && !practice || path==='/market.html') && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
      const shortMint = mint.slice(0,5)+'…'+mint.slice(-5);
      body = body.replace('id="sidebar-ca" disabled>CA: TBA',
        'id="sidebar-ca" data-mint="'+mint+'" title="'+mint+'" aria-label="Copy token contract address">CA: '+shortMint)
        .replace('id="market-coin" class="gust" hidden','id="market-coin" class="gust" href="https://pump.fun/coin/'+mint+'"')
        .replace('id="market-address" class="market-address" hidden','id="market-address" class="market-address"')
        .replace('<code id="market-mint"></code>','<code id="market-mint">'+mint+'</code>')
        .replace('role="status">Awaiting token launch</span>','role="status">Waiting for market data</span>');
    }
    return new Response(body,{headers:{'content-type':asset[0],'x-content-type-options':'nosniff','cache-control':'no-cache'}});
  } catch(e) { console.error('Flight service error',e.message); return response({error:'The airfield is reconnecting. Please retry.'},503); }
} };
`;
fs.mkdirSync(new URL('dist/server/',root),{recursive:true});
fs.writeFileSync(new URL('dist/server/index.js',root),'const ASSETS = '+JSON.stringify(assets)+';\nconst CONFIGURED_MINT = '+JSON.stringify(configuredMint)+';\n'+files+handler);
console.log('Built flight worker and '+Object.keys(assets).length+' assets.');
