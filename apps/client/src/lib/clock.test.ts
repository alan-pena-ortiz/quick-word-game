import { describe, expect, it } from 'vitest';
import { bestEstimate, sampleOffset, syncClock, toLocalTime } from './clock';

describe('sampleOffset', () => {
  it('assumes the server stamped the midpoint of the round trip', () => {
    // Sent at 1000, received at 1100 (rtt 100) → midpoint 1050; server said 6050.
    expect(sampleOffset({ clientSentAt: 1000, clientReceivedAt: 1100, serverNow: 6050 })).toEqual({
      offset: 5000,
      rtt: 100,
    });
  });

  it('handles a server clock behind the client', () => {
    expect(
      sampleOffset({ clientSentAt: 1000, clientReceivedAt: 1020, serverNow: 510 }).offset,
    ).toBe(-500);
  });
});

describe('bestEstimate', () => {
  it('returns null without samples', () => {
    expect(bestEstimate([])).toBeNull();
  });

  it('uses the lowest-RTT sample', () => {
    const estimate = bestEstimate([
      { clientSentAt: 0, clientReceivedAt: 400, serverNow: 9999 },
      { clientSentAt: 1000, clientReceivedAt: 1010, serverNow: 3005 },
      { clientSentAt: 2000, clientReceivedAt: 2200, serverNow: 1 },
    ]);
    expect(estimate).toEqual({ offset: 2000, rtt: 10 });
  });
});

describe('syncClock', () => {
  it('pings sequentially and picks the fastest round trip', async () => {
    let fakeNow = 0;
    const rtts = [300, 40, 120];
    const serverOffset = 1234;
    let call = 0;
    const ping = async (sentAt: number) => {
      const rtt = rtts[call++] ?? 0;
      fakeNow = sentAt + rtt;
      return sentAt + rtt / 2 + serverOffset;
    };
    const estimate = await syncClock(ping, 3, () => fakeNow);
    expect(call).toBe(3);
    expect(estimate).toEqual({ offset: serverOffset, rtt: 40 });
  });

  it('skips failed pings and returns null when all fail', async () => {
    const failing = async () => {
      throw new Error('timeout');
    };
    expect(await syncClock(failing, 2)).toBeNull();
  });
});

describe('toLocalTime', () => {
  it('converts server time to local time', () => {
    expect(toLocalTime(10_000, 2_000)).toBe(8_000);
    expect(toLocalTime(10_000, -500)).toBe(10_500);
  });
});
