import { describe, expect, it } from 'vitest';
import {
  parseDepth,
  parseKlines,
  parseTickerStream,
  parseTickers,
  parseTrades,
} from '../src/lib/parsers';

function tickerRow(
  symbol: string,
  lastPrice: string,
  quoteVolume: string,
  extra: Record<string, unknown> = {}
) {
  return {
    symbol,
    lastPrice,
    priceChangePercent: '1.5',
    openPrice: '1',
    highPrice: '2',
    lowPrice: '0.5',
    volume: '10',
    quoteVolume,
    weightedAvgPrice: '1.2',
    count: 42,
    ...extra,
  };
}

describe('parseTickers', () => {
  it('filters, sorts, ranks and maps valid rows', () => {
    const coins = parseTickers([
      tickerRow('BTCUSDT', '50000', '1000'),
      tickerRow('ETHUSDT', '3000', '2000'),
      tickerRow('USDCUSDT', '1', '9999'),
      tickerRow('BTCUSDC', '50000', '9999'),
      tickerRow('BADUSDT', '', '10'),
      tickerRow('ZEROUSDT', '0', '10'),
      tickerRow('NEGUSDT', '-1', '10'),
      { symbol: 'SOLUSDT' },
      null,
    ]);

    expect(coins.map((coin) => coin.symbol)).toEqual(['ETH', 'BTC']);
    expect(coins[0]).toEqual({
      id: 'eth',
      symbol: 'ETH',
      name: 'Ethereum',
      price: 3000,
      change: 1.5,
      open: 1,
      high: 2,
      low: 0.5,
      volume: 10,
      quoteVolume: 2000,
      trades: 42,
      weightedAvg: 1.2,
      rank: 1,
    });
    expect(coins[1]?.rank).toBe(2);
    expect(coins[1]?.name).toBe('Bitcoin');
  });

  it('caps the list at 100 pairs', () => {
    const rows = Array.from({ length: 105 }, (_, index) =>
      tickerRow(`T${index}USDT`, '1', String(105 - index))
    );
    const coins = parseTickers(rows);
    expect(coins).toHaveLength(100);
    expect(coins[0]?.symbol).toBe('T0');
    expect(coins[99]?.rank).toBe(100);
  });

  it('rejects a non-array payload', () => {
    expect(() => parseTickers('nope')).toThrow(
      'Unexpected Binance tickers response'
    );
  });
});

describe('parseKlines', () => {
  it('parses rows and skips malformed ones', () => {
    const candles = parseKlines([
      [1700000000000, '1', '2', '0.5', '1.5', '100'],
      [1700000000001, '2', '3', '1', '2', '50', 'ignored'],
      [1700000000002, '2'],
      ['bad', '1', '2', '0.5', '1.5', '100'],
      null,
    ]);

    expect(candles).toHaveLength(2);
    expect(candles[0]).toEqual({
      time: 1700000000000,
      open: 1,
      high: 2,
      low: 0.5,
      close: 1.5,
      volume: 100,
    });
  });

  it('rejects a non-array payload', () => {
    expect(() => parseKlines({})).toThrow(
      'Unexpected Binance klines response'
    );
  });
});

describe('parseDepth', () => {
  it('computes cumulative totals and spread', () => {
    const book = parseDepth({
      bids: [
        ['100', '2'],
        ['99', '3'],
        ['bad', '1'],
        null,
      ],
      asks: [['101', '1']],
    });

    expect(book.bids).toEqual([
      { price: 100, qty: 2, total: 2 },
      { price: 99, qty: 3, total: 5 },
    ]);
    expect(book.asks).toEqual([{ price: 101, qty: 1, total: 1 }]);
    expect(book.spread).toBe(1);
    expect(book.spreadPct).toBeCloseTo(1);
    expect(book.bidTotal).toBe(5);
    expect(book.askTotal).toBe(1);
  });

  it('handles an empty book', () => {
    const book = parseDepth({ bids: [], asks: [] });
    expect(book).toEqual({
      bids: [],
      asks: [],
      spread: 0,
      spreadPct: 0,
      bidTotal: 0,
      askTotal: 0,
    });
  });

  it('rejects malformed payloads', () => {
    expect(() => parseDepth(null)).toThrow(
      'Unexpected Binance depth response'
    );
    expect(() => parseDepth({ bids: [], asks: null })).toThrow(
      'Unexpected Binance depth response'
    );
  });
});

describe('parseTrades', () => {
  it('maps sides, reverses and skips malformed rows', () => {
    const trades = parseTrades([
      {
        id: 1,
        price: '100',
        qty: '0.5',
        quoteQty: '50',
        time: 1000,
        isBuyerMaker: true,
      },
      {
        id: 2,
        price: '101',
        qty: '1',
        quoteQty: '101',
        time: 2000,
        isBuyerMaker: false,
      },
      { id: 3, price: '1', qty: '1', quoteQty: '1', time: 3000 },
      null,
    ]);

    expect(trades).toHaveLength(2);
    expect(trades[0]).toEqual({
      id: 2,
      price: 101,
      qty: 1,
      quote: 101,
      time: 2000,
      side: 'buy',
    });
    expect(trades[1]).toEqual({
      id: 1,
      price: 100,
      qty: 0.5,
      quote: 50,
      time: 1000,
      side: 'sell',
    });
  });

  it('rejects a non-array payload', () => {
    expect(() => parseTrades(null)).toThrow(
      'Unexpected Binance trades response'
    );
  });
});

describe('parseTickerStream', () => {
  const row = {
    e: '24hrMiniTicker',
    s: 'BTCUSDT',
    c: '50000',
    o: '49000',
    h: '51000',
    l: '48000',
    v: '100',
    q: '5000000',
  };

  it('parses array and single payloads', () => {
    expect(parseTickerStream([row])).toEqual([
      {
        symbol: 'BTC',
        close: 50000,
        open: 49000,
        high: 51000,
        low: 48000,
        volume: 100,
        quoteVolume: 5000000,
      },
    ]);
    expect(parseTickerStream(row)).toHaveLength(1);
  });

  it('skips wrong events, non-USDT symbols and bad numbers', () => {
    const parsed = parseTickerStream([
      { ...row, e: '24hrTicker' },
      { ...row, s: 'BTCUSDC' },
      { ...row, s: 'USDT' },
      { ...row, s: 'ETHUSDT', c: 'nope' },
      { ...row, s: 'SOLUSDT', h: undefined },
      null,
    ]);
    expect(parsed).toEqual([]);
    expect(parseTickerStream(undefined)).toEqual([]);
  });
});
