const marketCache = new Map();
const marketRefreshMs = 300_000;

async function cachedMarketFeed(key, mint, clock, read) {
  let entry = marketCache.get(key);
  if (!entry) {
    entry = { nextCheck: 0, refreshing: false, snapshot: null };
    marketCache.set(key, entry);
  }
  if (!entry.refreshing && clock() >= entry.nextCheck) {
    entry.refreshing = true;
    try {
      const data = await read();
      if (data) {
        entry.snapshot = {status:'live',mint,...data,checkedAt:clock()};
        entry.nextCheck = clock() + marketRefreshMs;
      } else {
        entry.snapshot = entry.snapshot?.checkedAt!==undefined
          ? {...entry.snapshot,status:'stale'} : {status:'awaiting-market',mint};
        entry.nextCheck = clock() + 60_000;
      }
    } catch {
      entry.snapshot = entry.snapshot?.checkedAt!==undefined
        ? { ...entry.snapshot, status:'stale' }
        : { status:'unavailable', mint };
      entry.nextCheck = clock() + 60_000;
    } finally {
      entry.refreshing = false;
    }
  }
  return entry.snapshot ?? { status:'awaiting-data', mint };
}

export async function marketSnapshot(env, load = fetch, clock = Date.now) {
  const mint = env.PUMPFUN_MINT || '';
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return { status:'prelaunch' };
  if (!env.BIRDEYE_API_KEY) {
    return cachedMarketFeed('dex-market:'+mint,mint,clock,async ()=>{
      const url = new URL('https://api.dexscreener.com/tokens/v1/solana/'+mint);
      const result = await load(url,{signal:AbortSignal.timeout(8000)});
      if (!result.ok) throw new Error('DEX Screener unavailable');
      const pairs = await result.json();
      if (!Array.isArray(pairs)) throw new Error('Invalid pair list');
      // Choose the deepest indexed Solana pair for the configured base token.
      const liquidity = pair => Number.isFinite(pair.liquidity?.usd) ? pair.liquidity.usd : 0;
      const pair = pairs.filter(row=>row?.chainId==='solana' && row.baseToken?.address===mint &&
        Number.isFinite(row.marketCap) && row.marketCap>=0)
        .sort((a,b)=>liquidity(b)-liquidity(a))[0];
      return pair ? {source:'DEX Screener',marketCap:pair.marketCap} : null;
    });
  }
  return cachedMarketFeed('market:'+mint, mint, clock, async () => {
    const url = new URL('https://public-api.birdeye.so/defi/token_overview');
    url.searchParams.set('address', mint);
    const result = await load(url, {
      headers: { 'X-API-KEY': env.BIRDEYE_API_KEY, 'x-chain': 'solana' },
      signal: AbortSignal.timeout(8000),
    });
    if (!result.ok) throw new Error('Market data unavailable');
    const { data, success } = await result.json();
    const marketCap = data?.marketCap ?? data?.mc;
    const holders = data?.holder;
    if (success === false || data?.address !== mint || !Number.isFinite(marketCap) ||
        marketCap < 0 || !Number.isSafeInteger(holders) || holders < 0) {
      throw new Error('Incomplete market snapshot');
    }
    return { source:'Birdeye', marketCap, holders };
  });
}

const holderPageSize = 20;
const holderBrowseLimit = 10_000;

export async function holderSnapshot(env, load = fetch, clock = Date.now, offset = 0) {
  if (!Number.isSafeInteger(offset) || offset<0 || offset>=holderBrowseLimit || offset%holderPageSize!==0) {
    return {status:"invalid-page"};
  }
  const mint = env.PUMPFUN_MINT || '';
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return { status: 'prelaunch' };
  if (!env.BIRDEYE_API_KEY) return { status: 'awaiting-data', mint };
  return cachedMarketFeed('holders:'+mint+':'+offset, mint, clock, async () => {
    const url = new URL('https://public-api.birdeye.so/defi/v3/token/holder');
    url.search = new URLSearchParams({ address:mint, mode:'wallet', offset:String(offset), limit:String(holderPageSize) });
    const result = await load(url, {
      headers: { 'X-API-KEY': env.BIRDEYE_API_KEY, 'x-chain': 'solana' },
      signal: AbortSignal.timeout(8000),
    });
    if (!result.ok) throw new Error('Holder data unavailable');
    const { data, success } = await result.json();
    if (success !== true || !Number.isSafeInteger(data?.holder) || data.holder<0 || !Array.isArray(data?.items)) {
      throw new Error('Incomplete holder snapshot');
    }
    const unique = new Map();
    for (const row of data.items) {
      if (row?.mint!==mint || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(row?.owner||'') ||
          !Number.isFinite(row?.ui_amount) || row.ui_amount<=0) continue;
      if (!unique.has(row.owner)) unique.set(row.owner,row.ui_amount);
    }
    if (data.items.length>0 && !unique.size) throw new Error('Holder rows unavailable');
    const wallets = [...unique].sort((a,b)=>b[1]-a[1]).slice(0,holderPageSize)
      .map(([address,balance])=>({address,balance}));
    const end = offset + holderPageSize;
    return {holders:data.holder,wallets,offset,pageSize:holderPageSize,browseLimit:holderBrowseLimit,
      nextOffset:end<Math.min(data.holder,holderBrowseLimit)&&data.items.length===holderPageSize?end:null};
  });
}
