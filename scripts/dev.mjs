import {createServer} from 'node:http';
import {mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {openDB} from './sqlite.mjs';
const root = new URL('../',import.meta.url);
const result = spawnSync(process.execPath,['scripts/build.mjs'],{cwd:root,stdio:'inherit'});
if (result.status !== 0) process.exit(1);
const {default:worker} = await import('../dist/server/index.js');
mkdirSync(new URL('../.leafup/',import.meta.url),{recursive:true});
const db=openDB(new URL('../.leafup/flights.db',import.meta.url).pathname);
const flag=process.argv.findIndex(v=>v==='--port');
const port=Number((flag>=0 && process.argv[flag+1]) || process.env.PORT || 3000);
const server=createServer(async(req,res)=>{
  try {
    const host=req.headers.host, proto=req.headers['x-forwarded-proto']?.split(',')[0] || 'http';
    const url=new URL(req.url,proto+'://'+host);
    // Dev proxies often forward their public Origin with their upstream Host.
    const headers=new Headers(req.headers);
    if(req.headers['x-forwarded-host'] && headers.get('origin')===proto+'://'+req.headers['x-forwarded-host']) headers.set('origin',url.origin);
    const parts=[];let length=0;
    for await(const chunk of req){length+=chunk.length;if(length>2048){res.writeHead(413);res.end();return;}parts.push(chunk);}
    const r=await worker.fetch(new Request(url,{method:req.method,headers,body:parts.length?Buffer.concat(parts):undefined}),{DB:db,PUMPFUN_MINT:process.env.PUMPFUN_MINT,BIRDEYE_API_KEY:process.env.BIRDEYE_API_KEY});
    res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));
  } catch {res.writeHead(500);res.end('Request failed');}
});
server.listen(port,'0.0.0.0',()=>console.log('LEAFUP is listening on port '+port));
