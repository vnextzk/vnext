export class ProjectLockDO {
  private readonly state: DurableObjectState;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/lock" && request.method === "POST") {
      const body = (await request.json()) as { owner: string; ttlSeconds?: number };
      const now = Date.now();
      const lock = await this.state.storage.get<{ owner: string; expiresAt: number }>("lock");
      if (lock && lock.expiresAt > now) {
        return Response.json({ ok: false, owner: lock.owner }, { status: 409 });
      }
      await this.state.storage.put("lock", {
        owner: body.owner,
        expiresAt: now + (body.ttlSeconds ?? 300) * 1000,
      });
      return Response.json({ ok: true });
    }

    if (url.pathname === "/unlock" && request.method === "POST") {
      const body = (await request.json()) as { owner: string };
      const lock = await this.state.storage.get<{ owner: string; expiresAt: number }>("lock");
      if (!lock || lock.owner === body.owner) {
        await this.state.storage.delete("lock");
      }
      return Response.json({ ok: true });
    }

    return new Response("Not Found", { status: 404 });
  }
}
