import { altitude, span } from '../public/physics.js';

const idFormat = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const latestFlight = 'SELECT * FROM flights ORDER BY flight DESC LIMIT 1';
const eventFields = 'step, at, deadline, height, name';
const response = (payload, status = 200, headers = {}) => Response.json(payload, {
  status, headers: { 'Cache-Control': 'no-store', ...headers }
});
function publicFlight(row, token, now) {
  if (!row) return null;
  return { id: row.flight, started: row.started, at: row.at, deadline: row.deadline,
    height: row.height, gusts: row.steps, lastName: row.last_name,
    mine: Boolean(token && row.last_player === token), landed: now >= row.deadline };
}
async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
}
async function identity(req) {
  const match = /(?:^|;\s*)leaf_pilot=([\da-f-]{36})(?:;|$)/i.exec(req.headers.get('cookie') || '');
  return match && idFormat.test(match[1]) ? digest(match[1]) : null;
}
async function input(req) {
  if (!req.headers.get('content-type')?.startsWith('application/json')) return null;
  const raw = await req.text();
  if (raw.length > 1024) return null;
  try { const obj = JSON.parse(raw); return obj && typeof obj === 'object' ? obj : null; } catch { return null; }
}
async function detail(db, id, now, token) {
  const row = await db.prepare('SELECT * FROM flights WHERE flight=?').bind(id).first();
  if (!row) return response({error:'This flight has not launched yet.'},404);
  // Use evenly spaced samples for large flights and always include the last gust.
  const stride = Math.max(1, Math.ceil(row.steps / 200));
  const events = await db.prepare('SELECT ' + eventFields + ' FROM gusts WHERE flight=? AND ((step-1)%?=0 OR step=?) ORDER BY step')
    .bind(id, stride, row.steps).all();
  const { pilots } = await db.prepare('SELECT COUNT(DISTINCT player) AS pilots FROM gusts WHERE flight=? AND step<=?')
    .bind(id, row.steps).first();
  return response({now, flight:{...publicFlight(row, token, now), pilots}, events:events.results});
}
export async function api(req, db, clock = Date.now) {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;
  const now = clock();
  if (method !== 'GET' && method !== 'POST') return response({error:'Unsupported method.'},405);
  if (method === 'POST' && req.headers.has('origin') && req.headers.get('origin') !== url.origin)
    return response({error:'Open this flight on its own site.'},403);
  if (method === 'GET' && path === '/api/archive') {
    const before = Number(url.searchParams.get('before') || Number.MAX_SAFE_INTEGER);
    if (!Number.isSafeInteger(before) || before < 1) return response({error:'Invalid page.'},400);
    const rows = (await db.prepare('SELECT * FROM flights WHERE deadline<=? AND flight<? ORDER BY flight DESC LIMIT 13').bind(now,before).all()).results;
    const { leaves, relays } = await db.prepare('SELECT COUNT(*) AS leaves, COUNT(CASE WHEN steps>1 THEN 1 END) AS relays FROM flights WHERE deadline<=?').bind(now).first();
    const { invitedPilots } = await db.prepare('SELECT COUNT(*) AS invitedPilots FROM gusts WHERE invited=1').first();
    return response({flights:rows.slice(0,12).map(r=>publicFlight(r,null,now)),more:rows.length>12,leaves,relays,invitedPilots});
  }
  const token = await identity(req);
  if (method === 'GET' && /^\/api\/flights\/[1-9]\d{0,12}$/.test(path)) return detail(db,Number(path.split('/').pop()),now,token);
  if (method === 'GET' && path === '/api/state') {
    const row = await db.prepare(latestFlight).first();
    const recent = row ? (await db.prepare('SELECT '+eventFields+' FROM gusts WHERE flight=? AND step<=? ORDER BY step DESC LIMIT 4').bind(row.flight,row.steps).all()).results : [];
    const invite = row && token===row.last_player && now<row.deadline
      ? (await db.prepare('SELECT request_id FROM gusts WHERE id=?').bind(row.last_id).first())?.request_id
      : null;
    return response({now,flight:publicFlight(row,token,now),recent,invite:invite?row.flight+'.'+invite:null});
  }
  if (method === 'POST' && path === '/api/join') {
    const old = token && await db.prepare('SELECT name FROM players WHERE token=?').bind(token).first();
    if (old) return response({name:old.name});
    const secret = crypto.randomUUID();
    const name = 'Pilot-' + secret.slice(0,4).toUpperCase();
    await db.prepare('INSERT INTO players(token,name) VALUES(?,?)').bind(await digest(secret),name).run();
    const secure = url.protocol === 'https:' ? '; Secure' : '';
    return response({name},200,{'Set-Cookie':'leaf_pilot='+secret+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000'+secure});
  }
  if (method !== 'POST' || !['/api/name','/api/gust'].includes(path)) return response({error:'Unknown route.'},404);
  const player = token && await db.prepare('SELECT name FROM players WHERE token=?').bind(token).first();
  if (!player) return response({error:'Enable cookies and reconnect to take a turn.'},401);
  const body = await input(req);
  if (!body) return response({error:'Invalid request.'},400);
  if (path === '/api/name') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!/^[a-z0-9 _.-]{2,20}$/i.test(name)) return response({error:'Use 2–20 letters, numbers, spaces, dots, dashes or underscores.'},400);
    await db.prepare('UPDATE players SET name=? WHERE token=?').bind(name,token).run();
    return response({name});
  }
  if (typeof body.key !== 'string' || !idFormat.test(body.key) || !Number.isSafeInteger(body.flight) || body.flight<1)
    return response({error:'Invalid gust.'},400);
  const previous = await db.prepare('SELECT flight FROM gusts WHERE player=? AND request_id=?').bind(token,body.key).first();
  if (previous) return response({accepted:true,flight:previous.flight});
  const row = await db.prepare(latestFlight).first();
  const airborne = row && row.deadline > now;
  const flight = airborne ? row.flight : (row?.flight || 0)+1;
  if (flight !== body.flight) return response({error:'That flight has closed. Refreshing the airfield.'},409);
  if (airborne && row.last_player === token) return response({error:'Another pilot takes the next gust.'},409);
  const height = airborne ? altitude(row,now) : 36;
  const [sourceFlight, invite, extra] = typeof body.invite==='string' ? body.invite.split('.') : [];
  const sourceId = Number(sourceFlight);
  const validInvite = !extra && Number.isSafeInteger(sourceId) && sourceId>0 && idFormat.test(invite || '');
  // Compare the last accepted event inside the insertion to serialize simultaneous gusts.
  const result = await db.prepare(`INSERT INTO gusts(flight,step,at,deadline,height,player,name,request_id,invited)
      SELECT ?,?,?,?,?,?,?,?,
        CASE WHEN EXISTS(SELECT 1 FROM gusts WHERE flight=? AND request_id=? AND player<>?)
          AND NOT EXISTS(SELECT 1 FROM gusts WHERE player=?) THEN 1 ELSE 0 END
      WHERE COALESCE((SELECT MAX(id) FROM gusts),0)=? ON CONFLICT DO NOTHING RETURNING id`)
    .bind(flight,airborne?row.steps+1:1,now,now+span(height),height,token,player.name,body.key,
      validInvite?sourceId:null,validInvite?invite:null,token,token,row?.last_id || 0).first();
  if (!result) {
    const retried = await db.prepare('SELECT flight FROM gusts WHERE player=? AND request_id=?').bind(token,body.key).first();
    return retried ? response({accepted:true,flight:retried.flight}) : response({error:'A gust just arrived. Try the next one.'},409);
  }
  return response({accepted:true,flight});
}
