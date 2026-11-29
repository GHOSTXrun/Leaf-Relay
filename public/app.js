import {altitude, flightTime, serial} from './physics.js';
import {drawSpecimen, makeSky} from './art.js';
const $=id=>document.getElementById(id);
const paths={
  radar:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="m12 12 7-7"/>',
  wind:'<path d="M3 8h11a3 3 0 1 0-3-3M2 12h16a3 3 0 1 1-3 3M4 16h5a2.5 2.5 0 1 1-2.5 2.5"/>',
  link:'<path d="m10 13 4-4m-5 5-1 1a3.7 3.7 0 0 1-5.2-5.2l4-4a3.7 3.7 0 0 1 5.2 0m.1 3.2 1-1a3.7 3.7 0 0 1 5.2 5.2l-4 4a3.7 3.7 0 0 1-5.2 0" transform="translate(1 1)"/>',
  pulse:'<path d="M2 12h5l3-7 4 14 3-7h5"/>',activity:'<path d="M2 8h6m-6 5h4m-4 5h8m0-5h3l3-7 3 12 2-5h2"/>',
  timer:'<circle cx="12" cy="14" r="7"/><path d="M12 10v4l3 1M9 3h6m-3 1v3m5 1 2-2"/>',
  alt:'<path d="m2 18 7-11 3 5 3-4 7 10H2Zm5-7 2 2 2-2"/>',book:'<path d="M3 4c4-1 7 0 9 2 2-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2Zm9 2v14"/>',
  mute:'<path d="M3 9h4l5-4v14l-5-4H3Zm12 1 6 6m0-6-6 6"/>',
  sound:'<path d="M3 9h4l5-4v14l-5-4H3Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>'
};
function icon(el,key){el.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[key]+'</svg>';}
document.querySelectorAll('[data-icon]').forEach(el=>icon(el,el.dataset.icon));
const sky=makeSky($('scene'),$('sky'),$('tracker'),$('leaf'));
let flight=null,recent=[],pilot='',online=false,joining=null,offset=0,inflight=false,sending=false,pendingKey=null,firstLoad=true,deck=true;
let stamp='',recentStamp='',lastLanding=0,compiled=null,archiveCursor=null,archiveGeneration=0,peekId=-1,noticeTimer=0;
let archiveBusy=false,specToken=0;
const incomingLink=new URLSearchParams(location.search);
let sharedId=Number(incomingLink.get('flight'));
const incomingInvite=incomingLink.get('invite');
let outgoingInvite=null;
if(!Number.isSafeInteger(sharedId)||sharedId<1||sharedId>9999999999999)sharedId=0;
const now=()=>Date.now()+offset;
const active=()=>flight&&now()<flight.deadline;
const nextId=()=>active()?flight.id:(flight?.id||0)+1;
function toast(msg){$('notice').textContent=msg;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').textContent='',3900);}
function node(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el;}
async function api(path,body){
  const opts={cache:'no-store',credentials:'same-origin'};
  if(body!==undefined)Object.assign(opts,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const r=await fetch('/api/'+path,opts);
  const result=await r.json();if(!r.ok){const err=new Error(result.error||'Request failed.');err.status=r.status;throw err;}return result;
}
function system(connected){
  online=connected;$('system').classList.toggle('on',connected);$('system').querySelector('span').textContent=connected?'System online':'Reconnecting';
}
async function join(){
  if(pilot)return;
  if(!joining)joining=api('join',{}).then(r=>{pilot=r.name;$('pilot-name').value=pilot;}).finally(()=>joining=null);
  await joining;
}
function relative(at){return new Date(at).toLocaleTimeString('en-GB',{hour12:false,timeZone:'UTC'})+' UTC';}
function renderFeed(){
  const key=(flight?.id||0)+'/'+(flight?.gusts||0)+'/'+Boolean(active());
  if(key===recentStamp)return;recentStamp=key;
  const ul=$('feed');ul.replaceChildren();
  if(!recent.length){ul.append(node('li','empty','Airfield clear. The first gust starts the log.'));return;}
  if(!active()){const li=node('li','log-row');li.append(node('span','','Leaf landed'),node('time','',relative(flight.deadline)));ul.append(li);}
  for(const g of recent){const li=node('li','log-row');li.append(node('span','',g.name+(g.step===1?' launched the leaf':' sent gust '+g.step)),node('time','',relative(g.at)));ul.append(li);}
}
function update(){
  const flying=Boolean(active()),landed=Boolean(flight&&!flying),held=flying&&flight.mine;
  $('shared-specimen').hidden=!(sharedId&&flight&&(flight.id>sharedId||(flight.id===sharedId&&landed)));
  const key=[online,sending,flight?.id,flight?.gusts,landed,held,firstLoad].join('|');
  if(key!==stamp){
    stamp=key;
    $('flight-id').textContent=serial(flight?.id||1);
    $('gust-text').textContent=!online&&!firstLoad?'Reconnect':sending?'Sending…':held?'Invite a pilot':landed?'Start next flight':'Send a gust';
    $('gust').disabled=firstLoad||sending;
    $('flight-status').textContent=firstLoad?'Tuning in':!online?'Offline':landed?'Landed':flying?'Airborne':'Standby';
    $('stage-label').querySelector('span').textContent=landed?'TOUCHDOWN':flying?'TRACKING LEAF':'ON STANDBY';
    $('gust-count').textContent=String(flight?.gusts||0);
    renderFeed();
    if(landed&&flight.id!==lastLanding){
      lastLanding=flight.id;refreshPeek();
      if(!deck)loadCollection(true);
    }
  }
  const secondsLeft=flying?Math.max(1,Math.ceil((flight.deadline-now())/1000)):0;
  const stageTime=$('stage-countdown');
  const remaining=online&&secondsLeft?secondsLeft+'s to land':'';
  if(stageTime.textContent!==remaining)stageTime.textContent=remaining;
  const fraction=online&&flying?Math.max(0,Math.min(1,(flight.deadline-now())/(flight.deadline-flight.at))):0;
  $('stage-timer-track').style.setProperty('--flight-progress',(fraction*100).toFixed(2)+'%');
  const note=firstLoad?'Connecting to the airfield'
    :!online?'Last known flight state'
    :landed?'Specimen ready to view'
    :secondsLeft?(held?'Invite a pilot':'Send your gust')+' · '+secondsLeft+'s left'
    :'Waiting for the first gust';
  const flightNote=$('flight-note');
  if(flightNote.textContent!==note)flightNote.textContent=note;
  $('airtime').textContent=flight?flightTime(Math.min(now(),flight.deadline)-flight.started):'00:00:00';
  $('altitude').textContent=(flight?altitude(flight,now()):0).toFixed(1);
}
async function sync(force=false){
  if(inflight){if(force){await inflight;return sync(false);}return inflight;}
  inflight=(async()=>{
    try{
      await join();
      const t=Date.now();const state=await api('state');offset=state.now-(Date.now()+t)/2;
      if(flight&&state.flight&&(state.flight.id!==flight.id||state.flight.gusts>flight.gusts)){sky.wind();windSound();}
      flight=state.flight;recent=state.recent;outgoingInvite=state.invite;system(true);
    }catch{system(false);}
    finally{firstLoad=false;update();}
  })();
  try{await inflight;}finally{inflight=false;}
}
let audioContext=null,audioOn=false;
try{audioOn=localStorage.getItem('leafup-sound')==='yes';}catch{}
function drawSound(){icon($('sound').querySelector('.icon'),audioOn?'sound':'mute');$('sound').setAttribute('aria-label',audioOn?'Mute wind sound':'Turn wind sound on');$('sound').setAttribute('aria-pressed',String(audioOn));}
drawSound();
function unlockAudio(){if(audioOn){try{audioContext ||= new AudioContext();if(audioContext.state==='suspended')audioContext.resume().catch(()=>{});}catch{}}}
function windSound(){
  if(!audioOn||audioContext?.state!=='running')return;
  const ctx=audioContext,buf=ctx.createBuffer(1,ctx.sampleRate*.55,ctx.sampleRate),data=buf.getChannelData(0);
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
  const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();src.buffer=buf;
  filter.type='lowpass';filter.frequency.value=800;gain.gain.setValueAtTime(.002,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.14,ctx.currentTime+.13);gain.gain.exponentialRampToValueAtTime(.002,ctx.currentTime+.53);
  src.connect(filter).connect(gain).connect(ctx.destination);src.start();
}
$('sound').onclick=()=>{audioOn=!audioOn;try{localStorage.setItem('leafup-sound',audioOn?'yes':'no');}catch{}drawSound();unlockAudio();windSound();};
function targetUrl(id, invite){
  const u=new URL('/relay',location.origin);
  if(id)u.searchParams.set('flight',id);
  if(invite)u.searchParams.set('invite',invite);
  return u.href;
}
async function copyLink(url){
  try{await navigator.clipboard.writeText(url);toast('Flight link copied.');}
  catch{$('manual-link').value=url;if(!$('copy-dialog').open)$('copy-dialog').showModal();$('manual-link').select();}
}
async function shareFlight(id, landed = false){
  const invite = !landed && active() && flight.mine && flight.id===id ? outgoingInvite : null;
  const data = {title:'Leaf Relay', url:targetUrl(id,invite)};
  if(id) data.text = landed ? 'View our Leaf Relay specimen.' : 'Take the next turn in my Leaf Relay relay.';
  if(navigator.share){
    try{await navigator.share(data);return;}
    catch(error){if(error.name==='AbortError')return;}
  }
  await copyLink(data.url);
}
async function send(){
  if(firstLoad||sending)return;
  unlockAudio();
  if(!online){await sync(true);if(!online)toast('Airfield unavailable. Tap again to reconnect.');return;}
  if(active()&&flight.mine){await shareFlight(flight.id);return;}
  sending=true;update();
  const id=nextId();
  if(!pendingKey||pendingKey.flight!==id)pendingKey={flight:id,key:crypto.randomUUID(),invite:incomingInvite};
  try{
    await api('gust',pendingKey);pendingKey=null;sky.wind();if(!flight)windSound();toast('Gust sent. Pass the next turn to another pilot.');
  }catch(e){if(e.status&&e.status<500)pendingKey=null;if(e.status===401)pilot='';toast(e.message||'Could not send the gust.');}
  finally{await sync(true);sending=false;update();}
}
$('gust').onclick=send;$('share').onclick=()=>shareFlight(flight?.id||0, Boolean(flight&&!active()));
window.addEventListener('keydown',e=>{
  if(e.code==='Space'&&deck&&!document.querySelector('dialog[open]')&&!e.target.closest('input,button,a,textarea')){
    e.preventDefault();if(!e.repeat)send();
  }
});
let touch=null;
$('scene').addEventListener('touchstart',e=>{if(e.touches.length===1&&!e.target.closest('button'))touch=[e.touches[0].clientX,e.touches[0].clientY];},{passive:true});
$('scene').addEventListener('touchcancel',()=>touch=null);
$('scene').addEventListener('touchend',e=>{if(touch){const p=e.changedTouches[0];if(touch[1]-p.clientY>45&&Math.abs(touch[0]-p.clientX)<80)send();}touch=null;},{passive:true});
function navigate(tab){
  deck=tab==='deck';$('deck').hidden=!deck;$('archive').hidden=deck;
  $('nav-deck').removeAttribute('aria-current');$('nav-archive').removeAttribute('aria-current');$(deck?'nav-deck':'nav-archive').setAttribute('aria-current','page');
  if(!deck)loadCollection(true);scrollTo(0,0);
}
$('nav-deck').onclick=()=>navigate('deck');$('nav-archive').onclick=$('browse').onclick=$('community-tree-link').onclick=()=>navigate('archive');
$('nav-guide').onclick=()=>{$('name-status').textContent='';$('pilot-name').value=pilot;$('guide').showModal();};
document.querySelectorAll('dialog').forEach(d=>{
  d.querySelector('.close').onclick=()=>d.close();
  d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
});
$('name-form').onsubmit=async e=>{e.preventDefault();try{await join();const r=await api('name',{name:$('pilot-name').value});pilot=r.name;$('name-status').textContent='Saved for your next gust.';}catch(err){$('name-status').textContent=err.message;}};
function littleLeaf(){const img=new Image();img.src='/assets/maple.webp';img.alt='';return img;}
function updateTree(leaves,relays,invitedPilots){
  const label = `${leaves} ${leaves===1?'leaf':'leaves'} on the community tree`;
  $('tree-count').textContent=label;
  $('archive-tree-count').textContent=label;
  $('tree-relays').textContent=relays+' completed '+(relays===1?'relay':'relays');
  const next=(Math.floor(invitedPilots/10)+1)*10;
  $('invite-goal').max=next;
  $('invite-goal').value=invitedPilots;
  $('invite-goal-label').textContent=invitedPilots+' / '+next+' pilots played for the first time through invitations';
}
async function refreshPeek(){
  try{
    const {flights,leaves,relays,invitedPilots}=await api('archive');updateTree(leaves,relays,invitedPilots);const f=flights[0];if((f?.id||0)===peekId)return;
    peekId=f?.id||0;const box=$('archive-peek');box.replaceChildren(littleLeaf());
    if(!f){box.append(node('span','','Every landed leaf becomes a specimen.'));return;}
    const link=node('button','','Specimen '+serial(f.id)+' · '+flightTime(f.deadline-f.started)+' aloft');link.onclick=()=>openSpec(f.id);box.append(link);
  }catch{peekId=-1;}
}
const leafPositions = [
  [49,15],[33,22],[67,23],[22,32],[79,34],[43,35],
  [57,39],[31,45],[70,50],[18,53],[82,57],[49,57]
];
function renderTree(flights){
  const canvas=$('tree-branches'), ctx=canvas.getContext('2d');
  const width=canvas.width, height=canvas.height;
  ctx.clearRect(0,0,width,height);
  ctx.lineCap='round';
  ctx.strokeStyle='#8d7650';
  ctx.lineWidth=10;
  ctx.beginPath();
  ctx.moveTo(width*.5,height*.92);
  ctx.quadraticCurveTo(width*.53,height*.59,width*.49,height*.31);
  ctx.stroke();

  const leaves=$('tree-leaves');
  leaves.replaceChildren();
  leafPositions.forEach(([x,y],index)=>{
    const left=x/100*width, top=y/100*height;
    ctx.lineWidth=index<5?3:5;
    ctx.beginPath();
    ctx.moveTo(width*.5,height*(.37+y/160));
    ctx.quadraticCurveTo(width*(.45+x/1000),top+height*.09,left,top);
    ctx.stroke();
    const specimen=flights[index];
    if(!specimen)return;
    const label='Specimen '+serial(specimen.id);
    const button=node('button','tree-leaf');
    button.type='button';
    button.setAttribute('aria-label',label);
    button.title=label;
    button.style.left=x+'%';
    button.style.top=y+'%';
    button.append(littleLeaf());
    button.onclick=()=>openSpec(specimen.id);
    leaves.append(button);
  });
  $('tree-hint').textContent=flights.length?'Select a leaf to open its specimen.':'Each landing adds a leaf.';
}
async function loadCollection(reset){
  if(!reset&&archiveBusy)return;
  const generation=reset?++archiveGeneration:archiveGeneration;
  if(reset){archiveCursor=null;$('collection').replaceChildren(node('p','empty','Opening herbarium…'));}
  archiveBusy=true;$('more').disabled=true;
  try{
    const page=await api('archive'+(archiveCursor?'?before='+archiveCursor:''));
    if(generation!==archiveGeneration)return;
    updateTree(page.leaves,page.relays,page.invitedPilots);
    const box=$('collection');if(reset){box.replaceChildren();renderTree(page.flights);}
    if(!page.flights.length&&reset){
      const empty=node('div','archive-empty');empty.append(littleLeaf(),node('h2','','The first page is blank.'),node('p','','Start a flight and let it land to press the first specimen.'));box.append(empty);
    }
    for(const f of page.flights){
      const card=node('button','spec-card');card.append(littleLeaf(),node('span','caption',new Date(f.deadline).toISOString().slice(0,10)+' UTC'),node('strong','','Specimen '+serial(f.id)),node('p','',flightTime(f.deadline-f.started)+' aloft · '+f.gusts+' gust'+(f.gusts===1?'':'s')));card.onclick=()=>openSpec(f.id);box.append(card);
    }
    archiveCursor=page.flights.at(-1)?.id||archiveCursor;$('more').hidden=!page.more;
  }catch{if(generation===archiveGeneration){if(reset)$('collection').replaceChildren(node('p','empty','Archive unavailable. Try again.'));$('more').textContent='Retry archive';$('more').hidden=false;}}
  finally{if(generation===archiveGeneration){archiveBusy=false;$('more').disabled=false;}}
}
$('more').onclick=()=>loadCollection(!archiveCursor);
const specimenLog=node('details','feed');
const specimenLogTitle=node('summary','','Relay log');
const specimenLogRows=node('ol');
specimenLog.append(specimenLogTitle,specimenLogRows);
$('specimen').append(specimenLog);

function renderSpecimenLog(flight, events){
  specimenLog.open=false;
  specimenLogTitle.textContent=events.length<flight.gusts
    ? 'Relay log ('+events.length+' of '+flight.gusts+' gusts shown)'
    : 'Relay log ('+flight.gusts+' '+(flight.gusts===1?'gust':'gusts')+')';
  const rows=events.map(event=>{
    const row=node('li','log-row');
    row.value=event.step;
    row.append(node('span','','Gust '+event.step+' · '+event.name),node('time','',flightTime(event.at-flight.started)));
    return row;
  });
  specimenLogRows.replaceChildren(...rows);
}
async function openSpec(id){
  const token=++specToken;
  try{
    const data=await api('flights/'+id);if(token!==specToken)return;
    if(!data.flight.landed){navigate('deck');toast('Flight '+serial(id)+' is airborne. Send a gust to take your turn.');return;}
    $('spec-title').textContent='Flight '+serial(id);await drawSpecimen($('print'),data.flight,data.events);
    if(token!==specToken)return;
    renderSpecimenLog(data.flight,data.events);
    compiled=id;if(!$('specimen').open)$('specimen').showModal();
  }catch(e){toast(e.message);}
}
$('download').onclick=()=>{$('print').toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Leaf-Relay-specimen-'+serial(compiled)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);},'image/png');};
$('spec-link').onclick=()=>shareFlight(compiled,true);
$('shared-specimen').onclick=()=>openSpec(sharedId);
$('relay-again').onclick=()=>{
  sharedId=0;
  const url=new URL(location.href);
  url.pathname='/relay';
  url.searchParams.delete('flight');
  history.replaceState(history.state,'',url);
  $('specimen').close();
  navigate('deck');
  update();
  $('gust').focus();
};
let lastReadout=0;
function frame(t){if(deck&&!document.hidden){sky.draw(t,flight,now());if(t-lastReadout>110){update();lastReadout=t;}}requestAnimationFrame(frame);}
requestAnimationFrame(frame);
renderTree([]);
api('project').then(({mint})=>{if(mint){$('token-link').href='https://pump.fun/coin/'+encodeURIComponent(mint);$('token-row').hidden=false;}}).catch(()=>{});
await sync();
if(sharedId)openSpec(sharedId);
refreshPeek();
async function poll(){if(!document.hidden){await sync();if(peekId===-1)refreshPeek();}setTimeout(poll,active()?1400:3200);}setTimeout(poll,1500);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){sync();refreshPeek();if(!deck)loadCollection(true);}});
