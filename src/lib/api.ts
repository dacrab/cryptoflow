import { query } from '@solidjs/router';
import {
  parseDepth,
  parseKlines,
  parseTickers,
  parseTrades,
} from './parsers';
import type { Candle, Coin, OrderBook, RangeKey, Trade } from './types';

const API = 'https://api.binance.com/api/v3';

export const TICKER_STREAM = 'wss://stream.binance.com:9443/ws/!miniTicker@arr';

const RANGES: Record<RangeKey, { interval: string; limit: number }> = {
  '24h': { interval: '5m', limit: 288 },
  '7d': { interval: '1h', limit: 168 },
  '30d': { interval: '4h', limit: 180 },
  '90d': { interval: '12h', limit: 180 },
  '1y': { interval: '1d', limit: 365 },
};

async function request(path: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`);
  } catch {
    throw new Error('Could not reach Binance. Check your connection and try again.');
  }

  if (!res.ok) throw new Error(`Binance request failed (${res.status})`);
  const payload: unknown = await res.json();
  return payload;
}

export async function fetchTickers(): Promise<Coin[]> {
  return parseTickers(await request('/ticker/24hr'));
}

const pair = (base: string) => encodeURIComponent(`${base}USDT`);

async function fetchKlines(base: string, range: RangeKey): Promise<Candle[]> {
  const { interval, limit } = RANGES[range];
  return parseKlines(
    await request(`/klines?symbol=${pair(base)}&interval=${interval}&limit=${limit}`),
  );
}

export const getKlines = query(fetchKlines, 'klines');

export async function fetchDepth(base: string, limit = 12): Promise<OrderBook> {
  return parseDepth(
    await request(`/depth?symbol=${pair(base)}&limit=${limit}`),
  );
}

export async function fetchTrades(base: string, limit = 20): Promise<Trade[]> {
  return parseTrades(
    await request(`/trades?symbol=${pair(base)}&limit=${limit}`),
  );
}
