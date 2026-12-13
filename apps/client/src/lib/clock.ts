/** One round trip of the `time:ping` clock-sync exchange (all values epoch ms). */
export interface ClockSample {
  clientSentAt: number;
  clientReceivedAt: number;
  serverNow: number;
}

export interface ClockEstimate {
  /** Add to the local clock to get server time. */
  offset: number;
  rtt: number;
}

/** Offset of one sample, assuming the server stamped it halfway through the round trip. */
export function sampleOffset(sample: ClockSample): ClockEstimate {
  const rtt = Math.max(0, sample.clientReceivedAt - sample.clientSentAt);
  return { offset: sample.serverNow - (sample.clientSentAt + rtt / 2), rtt };
}

/** Picks the sample with the lowest RTT (least affected by queuing delay). */
export function bestEstimate(samples: readonly ClockSample[]): ClockEstimate | null {
  let best: ClockEstimate | null = null;
  for (const sample of samples) {
    const estimate = sampleOffset(sample);
    if (!best || estimate.rtt < best.rtt) best = estimate;
  }
  return best;
}

export type PingFn = (clientSentAt: number) => Promise<number>;

/**
 * Runs `count` sequential pings and returns the lowest-RTT estimate. Failed
 * pings are skipped; returns null when every ping failed.
 */
export async function syncClock(
  ping: PingFn,
  count = 5,
  now: () => number = Date.now,
): Promise<ClockEstimate | null> {
  const samples: ClockSample[] = [];
  for (let i = 0; i < count; i++) {
    const clientSentAt = now();
    try {
      const serverNow = await ping(clientSentAt);
      samples.push({ clientSentAt, clientReceivedAt: now(), serverNow });
    } catch {
      // Ignore a lost ping; the remaining samples are enough.
    }
  }
  return bestEstimate(samples);
}

/** Converts a server timestamp into the equivalent local `Date.now()` value. */
export function toLocalTime(serverTime: number, offset: number): number {
  return serverTime - offset;
}
