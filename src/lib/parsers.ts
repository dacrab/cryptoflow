import type { Candle, Coin, Level, OrderBook, Trade } from './types';
import { assetName } from './assets';

const STABLES = new Set([
  'USDC', 'FDUSD', 'TUSD', 'BUSD', 'DAI', 'USDP', 'USDD', 'USDE', 'USDS', 'USD1',
  'EUR', 'EURI', 'GBP', 'AEUR', 'XAUT', 'PAXG',
  'WBTC', 'WBETH', 'STETH', 'BETH', 'CBETH', 'RETH', 'WSTETH',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value !== 'string' || value.trim() === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function requireArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`Unexpected Binance ${label} response`);
  return value;
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`Unexpected Binance ${label} response`);
  return value;
}

export function parseTickers(payload: unknown): Coin[] {
  const rows = requireArray(payload, 'tickers');

  return rows
    .flatMap((row): Coin[] => {
      if (!isRecord(row)) return [];
      const rawSymbol = asString(row['symbol']);
      if (!rawSymbol?.endsWith('USDT')) return [];

      const symbol = rawSymbol.slice(0, -4);
      if (!symbol) return [];

      const price = asNumber(row['lastPrice']);
      const change = asNumber(row['priceChangePercent']);
      const open = asNumber(row['openPrice']);
      const high = asNumber(row['highPrice']);
      const low = asNumber(row['lowPrice']);
      const volume = asNumber(row['volume']);
      const quoteVolume = asNumber(row['quoteVolume']);
      const weightedAvg = asNumber(row['weightedAvgPrice']);
      const trades = asNumber(row['count']);
      if (
        price === undefined ||
        change === undefined ||
        open === undefined ||
        high === undefined ||
        low === undefined ||
        volume === undefined ||
        quoteVolume === undefined ||
        weightedAvg === undefined ||
        trades === undefined
      ) {
        return [];
      }

      return [
        {
          id: symbol.toLowerCase(),
          symbol,
          name: assetName(symbol),
          price,
          change,
          open,
          high,
          low,
          volume,
          quoteVolume,
          trades,
          weightedAvg,
          rank: 0,
        },
      ];
    })
    .filter((coin) => coin.price > 0 && coin.quoteVolume > 0 && !STABLES.has(coin.symbol))
    .sort((a, b) => b.quoteVolume - a.quoteVolume)
    .slice(0, 100)
    .map((coin, index) => ({ ...coin, rank: index + 1 }));
}

export function parseKlines(payload: unknown): Candle[] {
  const rows = requireArray(payload, 'klines');

  return rows.flatMap((row): Candle[] => {
    if (!Array.isArray(row) || row.length < 6) return [];
    const time = asNumber(row[0]);
    const open = asNumber(row[1]);
    const high = asNumber(row[2]);
    const low = asNumber(row[3]);
    const close = asNumber(row[4]);
    const volume = asNumber(row[5]);
    if (
      time === undefined ||
      open === undefined ||
      high === undefined ||
      low === undefined ||
      close === undefined ||
      volume === undefined
    ) {
      return [];
    }
    return [{ time, open, high, low, close, volume }];
  });
}



export function parseDepth(payload: unknown): OrderBook {
  const raw = requireRecord(payload, 'depth');
  const rawBids = requireArray(raw['bids'], 'depth');
  const rawAsks = requireArray(raw['asks'], 'depth');

  const toLevels = (rows: unknown[]): Level[] => {
    const levels: Level[] = [];
    let total = 0;
    for (const row of rows) {
      if (!Array.isArray(row)) continue;
      const price = asNumber(row[0]);
      const qty = asNumber(row[1]);
      if (price === undefined || qty === undefined) continue;
      total += qty;
      levels.push({ price, qty, total });
    }
    return levels;
  };

  const bids = toLevels(rawBids);
  const asks = toLevels(rawAsks);
  const bestBid = bids[0]?.price ?? 0;
  const bestAsk = asks[0]?.price ?? 0;
  const spread = bestAsk - bestBid;

  return {
    bids,
    asks,
    spread,
    spreadPct: bestBid > 0 ? (spread / bestBid) * 100 : 0,
    bidTotal: bids.at(-1)?.total ?? 0,
    askTotal: asks.at(-1)?.total ?? 0,
  };
}


export function parseTrades(payload: unknown): Trade[] {
  const rows = requireArray(payload, 'trades');

  return rows
    .flatMap((row): Trade[] => {
      if (!isRecord(row)) return [];
      const id = asNumber(row['id']);
      const price = asNumber(row['price']);
      const qty = asNumber(row['qty']);
      const quote = asNumber(row['quoteQty']);
      const time = asNumber(row['time']);
      const isBuyerMaker = row['isBuyerMaker'];
      if (
        id === undefined ||
        price === undefined ||
        qty === undefined ||
        quote === undefined ||
        time === undefined ||
        typeof isBuyerMaker !== 'boolean'
      ) {
        return [];
      }
      return [
        {
          id,
          price,
          qty,
          quote,
          time,
          side: isBuyerMaker ? 'sell' : 'buy',
        },
      ];
    })
    .reverse();
}


interface MiniTicker {
  symbol: string;
  close: number;
  open: number;
  high: number;
  low: number;
  volume: number;
  quoteVolume: number;
}

export function parseTickerStream(payload: unknown): MiniTicker[] {
  const rows = Array.isArray(payload) ? payload : [payload];
  const parsed: MiniTicker[] = [];

  for (const row of rows) {
    if (!isRecord(row)) continue;
    if (row['e'] !== '24hrMiniTicker') continue;
    const rawSymbol = asString(row['s']);
    if (!rawSymbol?.endsWith('USDT')) continue;

    const symbol = rawSymbol.slice(0, -4);
    if (!symbol) continue;
    const close = asNumber(row['c']);
    const open = asNumber(row['o']);
    const high = asNumber(row['h']);
    const low = asNumber(row['l']);
    const volume = asNumber(row['v']);
    const quoteVolume = asNumber(row['q']);
    if (
      close === undefined ||
      open === undefined ||
      high === undefined ||
      low === undefined ||
      volume === undefined ||
      quoteVolume === undefined
    ) {
      continue;
    }

    parsed.push({
      symbol,
      close,
      open,
      high,
      low,
      volume,
      quoteVolume,
    });
  }

  return parsed;
}
