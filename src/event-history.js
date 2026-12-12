// Keep decoded events only for this contract instance and browser session.
// A checkpoint is reusable only while its block is still on the same chain.
const histories = new WeakMap();
const maxEntries = 12;
const maxEvents = 10000;

export function clearHistory(contract) {
  histories.delete(contract);
}

async function blockHash(provider, height) {
  const block = await provider.send('eth_getBlockByNumber', ['0x' + height.toString(16), false]);
  if (!block?.hash) throw Error('无法核对历史区块，请稍后重新读取');
  return block.hash;
}

export async function readHistory(contract, filter, from, to, scan, progress, signal) {
  const provider = contract.runner?.provider || contract.runner;
  if (!provider?.send || !filter.getTopicFilter) return scan(from);
  const topics = await filter.getTopicFilter();
  const key = JSON.stringify([from, topics]);
  let cache = histories.get(contract);
  if (!cache) {
    cache = new Map();
    histories.set(contract, cache);
  }
  signal?.throwIfAborted();
  const previous = cache.get(key);
  const hash = await blockHash(provider, to);
  let start = from;
  let prefix = [];
  if (previous && previous.height <= to) {
    const checkpoint = previous.height === to ? hash : await blockHash(provider, previous.height);
    if (checkpoint === previous.hash) {
      prefix = previous.events;
      start = previous.height + 1;
    } else {
      cache.delete(key);
    }
  }
  signal?.throwIfAborted();
  if (start > to) {
    progress(to, to);
    return prefix.slice();
  }
  const events = prefix.concat(await scan(start));
  signal?.throwIfAborted();
  if (await blockHash(provider, to) !== hash) throw Error('读取期间发生区块重组，请重试');
  signal?.throwIfAborted();
  if (events.length <= maxEvents && (cache.get(key)?.height ?? -1) <= to) {
    cache.delete(key);
    if (cache.size >= maxEntries) cache.delete(cache.keys().next().value);
    cache.set(key, {height: to, hash, events: events.slice()});
  }
  return events;
}
