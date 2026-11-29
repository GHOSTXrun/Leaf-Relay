const marketCache = new Map();
const marketRefreshMs = 300_000;

export async function marketSnapshot(env, load = fetch, clock = Date.now) {
  const mint = env.PUMPFUN_MINT || '';
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return { status: 'prelaunch' };
  if (!env.BIRDEYE_API_KEY) return { status: 'awaiting-data', mint };

  let entry = marketCache.get(mint);
  if (!entry) {
    entry = { nextCheck: 0, refreshing: false, snapshot: null };
    marketCache.set(mint, entry);
  }
  if (!entry.refreshing && clock() >= entry.nextCheck) {
    entry.refreshing = true;
    try {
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
      entry.snapshot = { status: 'live', mint, marketCap, holders, checkedAt: clock() };
      entry.nextCheck = clock() + marketRefreshMs;
    } catch {
      entry.snapshot = entry.snapshot
        ? { ...entry.snapshot, status: 'stale' }
        : { status: 'unavailable', mint };
      entry.nextCheck = clock() + 60_000;
    }
    finally { entry.refreshing = false; }
  }
  return entry.snapshot ?? { status: 'awaiting-data', mint };
}
