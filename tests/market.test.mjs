import test from 'node:test';
import assert from 'node:assert/strict';
import { marketSnapshot } from '../src/market.mjs';

test('market stays grounded when the token or feed is unconfigured', async () => {
  const mint = 'So11111111111111111111111111111111111111112';
  const noFetch = () => { throw Error('Unexpected network request'); };
  assert.deepEqual(await marketSnapshot({}, noFetch), { status: 'prelaunch' });
  assert.deepEqual(await marketSnapshot({ PUMPFUN_MINT: mint }, noFetch), { status: 'awaiting-data', mint });
});

test('official overview maps USD valuation and current holder count, caches snapshots, and marks stale data', async () => {
  const mint = 'So11111111111111111111111111111111111111112';
  const env = { PUMPFUN_MINT: mint, BIRDEYE_API_KEY: 'test-key' };
  let time = 10_000, calls = 0;
  const clock = () => time;
  const load = async (url, options) => {
    assert.equal(url.hostname, 'public-api.birdeye.so');
    assert.equal(url.searchParams.get('address'), mint);
    assert.equal(options.headers['x-chain'], 'solana');
    calls++;
    return Response.json({ success: true, data: { address: mint, marketCap: calls===1 ? 125_000 : null, holder: 850 } });
  };
  assert.deepEqual(await marketSnapshot(env, load, clock), {status:'live',mint,marketCap:125_000,holders:850,checkedAt:10_000});
  time += 60_000;
  assert.equal((await marketSnapshot(env, load, clock)).holders,850);
  assert.equal(calls,1);
  time += 300_000;
  const stale = await marketSnapshot(env, load, clock);
  assert.equal(stale.status,'stale');
  assert.equal(stale.checkedAt,10_000);
  assert.equal(calls,2);
});
