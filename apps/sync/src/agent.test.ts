import { describe, expect, it } from "vitest";
import { backoffMs, initialise, round, runLoop, UPLOAD_BATCH, uploadOnce } from "./agent.ts";
import { CloudRefused, httpCloud, type ChangeEntry, type Cloud, type EventResult, type SyncEvent } from "./cloud.ts";
import type { Site, SiteStatus } from "./site.ts";

function event(n: number): SyncEvent {
  return { event_id: `e${n}`, seq: n, aggregate_type: "orders", event_type: "insert", payload: {}, payload_hash: "" };
}

function entry(pos: number): ChangeEntry {
  return { pos, entity: "products", op: "upsert", payload: { id: `p${pos}` } };
}

/** An in-memory site: an outbox, a cursor and what has been applied. */
function fakeSite(outbox: SyncEvent[] = [], status: Partial<SiteStatus> = {}) {
  const state = {
    outbox: [...outbox],
    acked: new Set<string>(),
    rejected: new Set<string>(),
    applied: [] as ChangeEntry[],
    cursor: status.cursor ?? 0,
    siteId: status.siteId ?? "site-1",
    staffHash: status.staffHash ?? "h1",
    staffApplied: 0,
    prepared: false,
    notes: {} as Record<string, string>,
  };
  const site: Site = {
    status: async () => ({ siteId: state.siteId, cursor: state.cursor, staffHash: state.staffHash }),
    pendingUpload: async (limit) => {
      const events = state.outbox
        .filter((e) => !state.acked.has(e.event_id) && !state.rejected.has(e.event_id))
        .slice(0, limit);
      return { json: JSON.stringify(events), count: events.length };
    },
    recordUpload: async (results) => {
      for (const r of results) {
        if (r.result === "applied" || r.result === "duplicate") state.acked.add(r.event_id);
        if (r.result === "rejected") state.rejected.add(r.event_id);
      }
    },
    applyEntries: async (entries) => {
      state.applied.push(...entries);
      state.cursor = Math.max(state.cursor, ...entries.map((e) => e.pos));
    },
    applyStaffAuth: async (auth) => {
      state.staffHash = auth.hash;
      state.staffApplied += 1;
    },
    prepareFresh: async () => {
      state.prepared = true;
      state.cursor = 0;
    },
    becomeSite: async (id) => {
      state.siteId = id;
    },
    note: async (values) => {
      Object.assign(state.notes, values);
    },
    picturePaths: async () => [],
    filesToSend: async () => [],
    recordFile: async () => undefined,
    close: async () => undefined,
  };
  return { site, state };
}

/** A cloud with a change log; ingest answers with a rule per event. */
function fakeCloud(log: ChangeEntry[] = [], answer: (e: SyncEvent) => EventResult["result"] = () => "applied") {
  const calls = { ingest: 0, pull: 0, staff: 0 };
  const cloud: Cloud = {
    hello: async () => ({
      site_id: "site-1",
      location_id: "loc",
      code: "bellfort",
      status: "provisioning",
      head_pos: log.length,
      staff_auth_hash: "h2",
      server_time: "",
    }),
    ingest: async (batch) => {
      calls.ingest += 1;
      const results: EventResult[] = [];
      for (const e of JSON.parse(batch.json) as SyncEvent[]) {
        const result = answer(e);
        results.push({ event_id: e.event_id, result });
        if (result === "deferred") break;
      }
      return results;
    },
    pull: async (after, limit) => {
      calls.pull += 1;
      const entries = log.filter((e) => e.pos > after).slice(0, limit);
      const last = entries.at(-1)?.pos ?? after;
      return { entries, head_pos: log.length, more: last < log.length, staff_auth_hash: "h2" };
    },
    staffAuth: async () => {
      calls.staff += 1;
      return { hash: "h2", users: [], identities: [], factors: [], profiles: [] };
    },
  };
  return { cloud, calls };
}

describe("upload", () => {
  it("sends the outbox in order and marks what the cloud took", async () => {
    const { site, state } = fakeSite([event(1), event(2), event(3)]);
    const { cloud } = fakeCloud();
    expect(await uploadOnce(cloud, site)).toEqual({ sent: 3, rejected: 0, more: false });
    expect(state.acked.size).toBe(3);
    expect(await uploadOnce(cloud, site)).toEqual({ sent: 0, rejected: 0, more: false });
  });

  it("stops at a deferred event and sends it again next time", async () => {
    const { site, state } = fakeSite([event(1), event(2), event(3)]);
    let parentArrived = false;
    const { cloud } = fakeCloud([], (e) => (e.event_id === "e2" && !parentArrived ? "deferred" : "applied"));
    expect(await uploadOnce(cloud, site)).toMatchObject({ sent: 1, more: false });
    expect([...state.acked]).toEqual(["e1"]);
    parentArrived = true;
    expect(await uploadOnce(cloud, site)).toMatchObject({ sent: 2 });
    expect(state.acked.size).toBe(3);
  });

  it("a rejected event is kept out of later uploads, never dropped silently", async () => {
    const { site, state } = fakeSite([event(1), event(2)]);
    const { cloud } = fakeCloud([], (e) => (e.event_id === "e1" ? "rejected" : "applied"));
    expect(await uploadOnce(cloud, site)).toEqual({ sent: 1, rejected: 1, more: false });
    expect(state.rejected.has("e1")).toBe(true);
    expect(await site.pendingUpload(10)).toEqual({ json: "[]", count: 0 });
  });

  it("asks for another round when a batch was full", async () => {
    const many = Array.from({ length: UPLOAD_BATCH + 5 }, (_, i) => event(i + 1));
    const { site } = fakeSite(many);
    const { cloud } = fakeCloud();
    expect((await uploadOnce(cloud, site)).more).toBe(true);
    expect((await uploadOnce(cloud, site)).sent).toBe(5);
  });

  it("a re-sent event the cloud already has counts as delivered", async () => {
    const { site, state } = fakeSite([event(1)]);
    const { cloud } = fakeCloud([], () => "duplicate");
    await uploadOnce(cloud, site);
    expect(state.acked.has("e1")).toBe(true);
  });
});

describe("the cloud client", () => {
  it("sends the site's events byte for byte, so numbers keep the form their hash was made from", async () => {
    let sent = "";
    let headers: Record<string, string> = {};
    const fetcher = (async (_url: string, init: RequestInit) => {
      sent = String(init.body);
      headers = init.headers as Record<string, string>;
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    const cloud = httpCloud("https://cloud.test", "pk", () => "token", fetcher);
    await cloud.ingest({ json: '[{"payload": {"quantity": 2.000}}]', count: 1 });
    expect(sent).toBe('{"p":{"events":[{"payload": {"quantity": 2.000}}]}}');
    expect(headers["content-profile"]).toBe("api");
    expect(headers["x-makola-device-token"]).toBe("token");
  });
});

describe("a round", () => {
  it("pulls after the cursor, applies in order and refreshes the staff accounts when they changed", async () => {
    const { site, state } = fakeSite([], { cursor: 1 });
    const { cloud, calls } = fakeCloud([entry(1), entry(2), entry(3)]);
    const result = await round(cloud, site);
    expect(state.applied.map((e) => e.pos)).toEqual([2, 3]);
    expect(state.cursor).toBe(3);
    expect(result).toMatchObject({ pulled: 2, staffUpdated: true, more: false });
    expect(calls.staff).toBe(1);
    expect((await round(cloud, site)).staffUpdated).toBe(false);
  });
});

describe("first start", () => {
  it("prepares a fresh database, pulls everything, copies the staff and becomes the site", async () => {
    const { site, state } = fakeSite([], { siteId: null as unknown as string, cursor: 0 });
    state.siteId = null as unknown as string;
    const log = Array.from({ length: 1200 }, (_, i) => entry(i + 1));
    const { cloud } = fakeCloud(log);
    await initialise(cloud, site, "0.1.0", () => undefined);
    expect(state.prepared).toBe(true);
    expect(state.applied).toHaveLength(1200);
    expect(state.staffApplied).toBe(1);
    expect(state.siteId).toBe("site-1");
  });

  it("refuses a database that belongs to another site", async () => {
    const { site } = fakeSite([], { siteId: "site-9" });
    const { cloud } = fakeCloud();
    await expect(initialise(cloud, site, "0.1.0", () => undefined)).rejects.toThrow(/another site/);
  });
});

describe("the loop", () => {
  it("backs off from 2 s to 5 minutes", () => {
    expect(backoffMs(1, () => 0)).toBe(2000);
    expect(backoffMs(2, () => 0)).toBe(4000);
    expect(backoffMs(20, () => 0)).toBe(300_000);
    expect(backoffMs(1, () => 1)).toBe(2500);
  });

  it("keeps going through errors, notes them, and recovers", async () => {
    const { site, state } = fakeSite([event(1)]);
    const { cloud } = fakeCloud();
    let failing = 2;
    const flaky: Cloud = {
      ...cloud,
      ingest: async (batch) => {
        if (failing-- > 0) throw new Error("network down");
        return cloud.ingest(batch);
      },
    };
    const controller = new AbortController();
    const events: string[] = [];
    const waits: number[] = [];
    await runLoop(flaky, site, {
      idleMs: 5000,
      signal: controller.signal,
      log: (name) => {
        events.push(name);
        if (name === "sync.round") controller.abort();
      },
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    expect(events).toEqual(["sync.error", "sync.error", "sync.recovered", "sync.round"]);
    expect(waits.slice(0, 2).every((ms) => ms >= 2000)).toBe(true);
    expect(state.acked.has("e1")).toBe(true);
    expect(state.notes.last_error).toBe("network down");
    expect(state.notes.last_success_at).toBeDefined();
  });

  it("waits five minutes when the cloud refuses the site, and carries on serving it", async () => {
    const { site } = fakeSite([event(1)]);
    const refusing: Cloud = {
      ...fakeCloud().cloud,
      ingest: async () => {
        throw new CloudRefused("MAKOLA_DEVICE_REVOKED: gone", "MAKOLA_DEVICE_REVOKED");
      },
    };
    const controller = new AbortController();
    const waits: number[] = [];
    await runLoop(refusing, site, {
      idleMs: 5000,
      signal: controller.signal,
      log: () => undefined,
      sleep: async (ms) => {
        waits.push(ms);
        controller.abort();
      },
    });
    expect(waits).toEqual([300_000]);
  });
});
