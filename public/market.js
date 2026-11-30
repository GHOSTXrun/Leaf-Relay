import { batches } from './treasury-data.js';

const $ = id => document.getElementById(id);
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const count = new Intl.NumberFormat('en-US');
const caButton = $('sidebar-ca');
let tokenMint = caButton.dataset.mint || '';
const caStatus = $('sidebar-ca-status');
caButton.onclick = async () => {
  if (!tokenMint) return;
  try {
    await navigator.clipboard.writeText(tokenMint);
    caStatus.textContent = 'CA copied.';
  } catch {
    $('market-address').scrollIntoView({block:'center'});
    const selection = getSelection();
    const range = document.createRange();
    range.selectNodeContents($('market-mint'));
    selection.removeAllRanges();
    selection.addRange(range);
    caStatus.textContent = 'CA selected. Copy it from the page.';
  }
};
let windTimer;
function playBreeze() {
  const scene = $('market-scene'), leaf = $('market-leaf');
  clearTimeout(windTimer);
  scene.classList.remove('wind-pulse');
  leaf.classList.remove('market-wind');
  void scene.offsetWidth;
  scene.classList.add('wind-pulse');
  leaf.classList.add('market-wind');
  windTimer = setTimeout(() => {
    scene.classList.remove('wind-pulse');
    leaf.classList.remove('market-wind');
  },950);
}
$('stir-breeze').onclick = playBreeze;
let lastHolders = null;
const statuses = {
  prelaunch: 'Awaiting token launch',
  'awaiting-data': 'Data feed pending',
  'awaiting-market': 'Waiting for market data',
  unavailable: 'Market data unavailable',
  stale: 'Showing last available data',
  live: 'Market data active',
};

function render(data) {
  const status = statuses[data.status];
  if ($('market-status').textContent !== status) $('market-status').textContent = status;
  if (data.mint) {
    $('market-coin').href = 'https://pump.fun/coin/' + encodeURIComponent(data.mint);
    $('market-coin').hidden = false;
    $('market-mint').textContent = data.mint;
    tokenMint = data.mint;
    caButton.textContent = 'CA: ' + tokenMint.slice(0,5) + '…' + tokenMint.slice(-5);
    caButton.title = tokenMint;
    caButton.setAttribute('aria-label','Copy token contract address');
    caButton.disabled = false;
    $('market-address').hidden = false;
  }
  if (!Number.isFinite(data.marketCap)) return;
  $('market-cap').textContent = dollars.format(data.marketCap);
  const altitude = Math.min(1, Math.log10(1 + data.marketCap / 1000) / 5);
  $('market-scene').style.setProperty('--leaf-height', (77 - altitude * 61) + '%');
  const checked = new Date(data.checkedAt);
  $('market-check').textContent = data.source + ' · Last checked ' + checked.toLocaleTimeString('en-US');
  $('market-check').hidden = false;
}

let holderOffset=0, holderNext=null, holderPageSize=20, holderBusy=false;
const holderPrevButton=$('holders-prev'), holderNextButton=$('holders-next');
function updateHolderButtons(){
  holderPrevButton.disabled=holderBusy||holderOffset===0;
  holderNextButton.disabled=holderBusy||holderNext===null;
}
holderPrevButton.onclick=()=>loadHolders(Math.max(0,holderOffset-holderPageSize));
holderNextButton.onclick=()=>{if(holderNext!==null)loadHolders(holderNext);};

function renderHolders(data) {
  const label = data.status==='stale' ? 'Showing the last available holder snapshot'
    : data.status==='awaiting-data' ? 'Holder feed pending' : statuses[data.status];
  $('holder-state').textContent = label;
  if (!Array.isArray(data.wallets) || !Number.isSafeInteger(data.holders)) return;
  holderOffset=data.offset;holderNext=data.nextOffset;holderPageSize=data.pageSize;
  $('market-holders').textContent = count.format(data.holders);
  if (data.status==='live' && lastHolders!==null && data.holders>lastHolders) playBreeze();
  lastHolders = data.holders;
  const rows = data.wallets.map(({address,balance},index)=>{
    const tr = document.createElement('tr');
    tr.insertCell().textContent = count.format(data.offset+index+1);
    const link = document.createElement('a');
    link.href = 'https://explorer.solana.com/address/' + encodeURIComponent(address);
    link.textContent = address.slice(0,6)+'…'+address.slice(-6);
    link.title = address;
    link.setAttribute('aria-label', address);
    tr.insertCell().append(link);
    tr.insertCell().textContent = count.format(balance);
    return tr;
  });
  $('holder-rows').replaceChildren(...rows);
  $('holder-table').hidden = !rows.length;
  $('holder-pager').hidden = !rows.length && !data.offset;
  const limit=data.holders>data.browseLimit?' (first '+count.format(data.browseLimit)+' available)':'';
  $('holder-page').textContent=(rows.length?count.format(data.offset+1)+'–'+count.format(data.offset+rows.length)+' of ':'')+count.format(data.holders)+limit;
  if (data.status==='live') $('holder-state').textContent = rows.length ? 'Ranked by token balance' : 'No holder wallets yet';
}

function renderActivity() {
  const names = {feeClaim:'Creator fee claim',reward:'Community reward',buyback:'Buyback',lock:'Token lock'};
  const records = [...batches].reverse().flatMap(batch=>Object.entries(names)
    .filter(([field])=>/^[1-9A-HJ-NP-Za-km-z]{87,88}$/.test(batch[field]??''))
    .map(([field,label])=>{
      const row = document.createElement('li'), text = document.createElement('span'), link = document.createElement('a');
      text.textContent = label + ' · ' + batch.label;
      link.textContent = 'View transaction ↗';
      link.href = 'https://explorer.solana.com/tx/' + encodeURIComponent(batch[field]);
      row.append(text,link);
      return row;
    }));
  $('market-activity').replaceChildren(...records.slice(0,12));
  $('activity-empty').hidden = Boolean(records.length);
}

function selectNavigation() {
  for (const link of document.querySelectorAll('.market-sidebar a[href^="#"]')) {
    if (link.hash === (location.hash||'#top')) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  }
}
addEventListener('hashchange',selectNavigation);
selectNavigation();
renderActivity();

async function loadFeed(path, renderFeed, fallback) {
  try {
    const response = await fetch(path);
    if (!response.ok) throw new Error('Feed unavailable');
    renderFeed(await response.json());
  } catch {
    renderFeed({status:fallback});
  }
}

async function loadHolders(offset) {
  if(holderBusy)return;
  holderBusy=true;updateHolderButtons();
  try {
    await loadFeed('/api/holders?offset='+offset,renderHolders,lastHolders===null?'unavailable':'stale');
  } finally {
    holderBusy=false;updateHolderButtons();
  }
}

async function poll() {
  try {
    if (document.hidden) return;
    await Promise.all([
      loadFeed('/api/market',render,$('market-check').hidden ? 'unavailable' : 'stale'),
      loadHolders(holderOffset)
    ]);
  } finally {
    setTimeout(poll,60_000);
  }
}

poll();
