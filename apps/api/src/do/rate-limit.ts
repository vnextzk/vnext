export class RateLimitDO {
  private readonly state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return new Response("Not Found", { status: 404 });
    }
    const body = (await request.json()) as {
      key: string;
      limit: number;
      windowSeconds: number;
    };
    const now = Date.now();
    const windowStart = now - body.windowSeconds * 1000;
    const hits = ((await this.state.storage.get<number[]>("hits")) ?? []).filter(
      (hit) => hit > windowStart,
    );
    if (hits.length >= body.limit) {
      await this.state.storage.put("hits", hits);
      return Response.json({ ok: false, remaining: 0 }, { status: 429 });
    }
    hits.push(now);
    await this.state.storage.put("hits", hits);
    return Response.json({ ok: true, remaining: body.limit - hits.length });
  }
}
