/**
 * Reproducible contention, live SSE delivery, and 50-for-10 throughput benchmark
 * against the running StagePass Express API + real Azure Cosmos DB.
 *
 * Usage: npx tsx src/scripts/benchmarkContention.ts [baseUrl]
 */
import { performance } from 'node:perf_hooks';

interface LatencyStats {
  count: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return Math.round(sorted[idx] * 100) / 100;
}

function computeStats(samples: number[]): LatencyStats {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    p99Ms: percentile(sorted, 99),
    maxMs: sorted.length ? Math.round(sorted[sorted.length - 1] * 100) / 100 : 0,
  };
}

async function run(): Promise<void> {
  const baseUrl = process.argv[2] ?? 'http://localhost:5000/api';

  const login = async (email: string, password: string): Promise<string> => {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) throw new Error(`Login failed for ${email}: ${res.status}`);
    const body = (await res.json()) as { token: string };
    return body.token;
  };

  const suffix = Date.now().toString().slice(-6);
  const adminToken = await login('admin@stagepass.dev', 'Admin@1234');
  const regRes = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: `Bench Buyer ${suffix}`,
      email: `bench-${suffix}@stagepass.dev`,
      password: 'BenchPassword@123',
    }),
  });
  if (!regRes.ok) throw new Error(`Benchmark buyer register failed: ${regRes.status}`);
  const { token: userToken } = (await regRes.json()) as { token: string };

  const createBenchmarkEvent = async (code: string, seats: number): Promise<string> => {
    const res = await fetch(`${baseUrl}/events`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        eventCode: code,
        name: `Benchmark ${code}`,
        venue: 'Cosmos Bench Hall',
        venueTimeZone: 'Asia/Kolkata',
        category: 'conference',
        dateTime: '2027-08-01T18:00:00.000Z',
        ticketPrice: 100,
        seatsAvailable: seats,
      }),
    });
    if (!res.ok) {
      throw new Error(`Failed to create benchmark event ${code}: ${await res.text()}`);
    }
    const body = (await res.json()) as { event: { id: string } };
    return body.event.id;
  };

  // 1. 20 x 1-seat contention races + live SSE broadcast measurement
  const raceEventId = await createBenchmarkEvent(`BENCH-RACE-${suffix}`, 1);
  const sseReceivedAt = new Map<number, number>();
  const abortController = new AbortController();

  const sseLoop = (async () => {
    const res = await fetch(`${baseUrl}/events/${raceEventId}/stream`, {
      headers: { Authorization: `Bearer ${userToken}` },
      signal: abortController.signal,
    });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const payload = JSON.parse(line.slice(6)) as { version: number };
          sseReceivedAt.set(payload.version, performance.now());
        }
      }
    }
  })().catch(() => undefined);

  await new Promise((r) => setTimeout(r, 100));

  const conflictLatencies: number[] = [];
  const sseDeliveryLatencies: number[] = [];
  let raceWins = 0;
  let raceConflicts = 0;
  let raceErrors = 0;

  for (let trial = 0; trial < 20; trial++) {
    if (trial > 0) {
      const addRes = await fetch(`${baseUrl}/events/${raceEventId}/add-seats`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ seats: 1 }),
      });
      if (!addRes.ok) throw new Error(`add-seats failed: ${addRes.status}`);
    }

    const attempt = async () => {
      const t0 = performance.now();
      const res = await fetch(`${baseUrl}/events/${raceEventId}/book`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${userToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ tickets: 1 }),
      });
      const elapsed = performance.now() - t0;
      return { status: res.status, elapsed, body: await res.json() as { booking?: { id: string } } };
    };

    const [a, b] = await Promise.all([attempt(), attempt()]);
    const trialEnd = performance.now();
    for (const r of [a, b]) {
      if (r.status === 201) raceWins += 1;
      else if (r.status === 409) {
        raceConflicts += 1;
        conflictLatencies.push(r.elapsed);
      } else {
        raceErrors += 1;
      }
    }
    // Find latest SSE event matching this booking version (trial=0 -> version 2, then +2 per add-seats+book)
    const expectedVersion = 2 + trial * 2;
    await new Promise((r) => setTimeout(r, 50));
    const sseTs = sseReceivedAt.get(expectedVersion);
    if (sseTs !== undefined) {
      sseDeliveryLatencies.push(Math.max(0, sseTs - (trialEnd - Math.min(a.elapsed, b.elapsed))));
    }
  }

  abortController.abort();
  await sseLoop;

  // 2. 50 concurrent 1-ticket requests against 10 tickets on live Cosmos DB
  const surgeEventId = await createBenchmarkEvent(`BENCH-SURGE-${suffix}`, 10);
  const surgeLatencies: number[] = [];
  const surgeStatuses: Record<number, number> = {};

  const surgeResults = await Promise.all(
    Array.from({ length: 50 }, async () => {
      const t0 = performance.now();
      const res = await fetch(`${baseUrl}/events/${surgeEventId}/book`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${userToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ tickets: 1 }),
      });
      const elapsed = performance.now() - t0;
      surgeLatencies.push(elapsed);
      surgeStatuses[res.status] = (surgeStatuses[res.status] ?? 0) + 1;
      return res.status;
    })
  );

  const checkEventRes = await fetch(`${baseUrl}/events/${surgeEventId}`, {
    headers: { Authorization: `Bearer ${userToken}` },
  });
  const checkEventBody = (await checkEventRes.json()) as { event: { seatsAvailable: number } };

  // Clean up benchmark events (they archive cleanly since they have bookings)
  await fetch(`${baseUrl}/events/${raceEventId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  await fetch(`${baseUrl}/events/${surgeEventId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });

  console.log(
    JSON.stringify(
      {
        networkProfile: 'Local Express (localhost:5000) -> Azure Cosmos DB (Central India, 400 RU/s shared)',
        raceTrials: {
          trials: 20,
          wins: raceWins,
          conflicts: raceConflicts,
          errors: raceErrors,
          conflictLatency: computeStats(conflictLatencies),
          conflictMissed250ms: conflictLatencies.filter((x) => x > 250).length,
          sseDeliveryLatency: computeStats(sseDeliveryLatencies),
          sseMissed500ms: sseDeliveryLatencies.filter((x) => x > 500).length,
        },
        surge50For10: {
          totalRequests: surgeResults.length,
          statusCounts: surgeStatuses,
          remainingSeats: checkEventBody.event.seatsAvailable,
          latency: computeStats(surgeLatencies),
        },
      },
      null,
      2
    )
  );
}

run().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
