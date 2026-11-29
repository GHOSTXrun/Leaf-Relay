const $ = id => document.getElementById(id);
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const count = new Intl.NumberFormat('en-US');
let lastHolders = null;
const statuses = {
  prelaunch: 'Waiting for launch',
  'awaiting-data': 'Data feed pending',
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
  }
  if (!Number.isFinite(data.marketCap) || !Number.isSafeInteger(data.holders)) return;
  $('market-cap').textContent = dollars.format(data.marketCap);
  $('market-holders').textContent = count.format(data.holders);
  const altitude = Math.min(1, Math.log10(1 + data.marketCap / 1000) / 5);
  $('market-scene').style.setProperty('--leaf-height', (77 - altitude * 61) + '%');
  const leaf = $('market-leaf');
  if (data.status === 'live' && lastHolders !== null && data.holders > lastHolders) {
    leaf.classList.remove('market-wind');
    requestAnimationFrame(() => leaf.classList.add('market-wind'));
  }
  lastHolders = data.holders;
  const checked = new Date(data.checkedAt);
  $('market-check').textContent = 'Birdeye · Last checked ' + checked.toLocaleTimeString();
  $('market-check').hidden = false;
}

async function poll() {
  try {
    if (document.hidden) return;
    const response = await fetch('/api/market');
    if (!response.ok) throw new Error('Feed unavailable');
    render(await response.json());
  } catch {
    render({ status: lastHolders === null ? 'unavailable' : 'stale' });
  } finally {
    setTimeout(poll, 60_000);
  }
}

poll();
