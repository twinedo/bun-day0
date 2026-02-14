const port = Number(process.env.PORT ?? 3000);

type Guard<T> = (value: unknown) => value is T;
type UppercaseBody = { text: string };

type SumBody = { a: number; b: number };

const isSumBody: Guard<SumBody> = (value): value is SumBody => {
  return (
    isRecord(value) &&
    typeof value.a === "number" &&
    typeof value.b === "number" &&
    Number.isFinite(value.a) &&
    Number.isFinite(value.b)
  );
};



type JsonParseOk<T> = { ok: true; data: T };
type JsonParseErr = { ok: false; status: number; error: string };

type JsonParseResult<T> = JsonParseOk<T> | JsonParseErr;

async function parseJson<T>(
  req: Request,
  guard: Guard<T>,
  options?: { maxBytes?: number }
): Promise<JsonParseResult<T>> {
  // Optional: reject huge bodies early (basic safety)
  const maxBytes = options?.maxBytes ?? 1_000_000; // 1MB default

  const contentLength = req.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) {
    return { ok: false, status: 413, error: "Payload too large" };
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON" };
  }

  if (!guard(raw)) {
    return { ok: false, status: 400, error: "Invalid request body" };
  }

  return { ok: true, data: raw };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

const isUppercaseBody: Guard<UppercaseBody> = (value): value is UppercaseBody => {
  return isRecord(value) && typeof value.text === "string";
};


const server = Bun.serve({
  port,
  async fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === "/") {
      return new Response("Hello from Bun 1.3.9 🥟\n");
    }

    if (url.pathname === "/health") {
      return Response.json({ ok: true, bun: Bun.version });
    }

    if (url.pathname === "/echo") {
      const msg = url.searchParams.get("msg");
      if (!msg) {
        return Response.json({ error: "msg is required" }, { status: 400 });
      }
      return Response.json({ echo: msg });
    }

    if (url.pathname === '/uppercase') {
      if (req.method !== 'POST') {
        return new Response("Method not Allowed", { status: 405 })
      }

      const parsed = await parseJson(req, isUppercaseBody);
      if (!parsed.ok) {
        return Response.json({ error: parsed.error }, { status: parsed.status })
      }

      const text = parsed.data.text.trim();
      if (text.length === 0) {
        return Response.json({ error: 'text is required' }, { status: 400 })
      }

      return Response.json({ result: text.toUpperCase() })
    }

    if (url.pathname === "/sum") {
      if (req.method !== "POST") {
        return new Response("Method not Allowed", { status: 405 });
      }

      const parsed = await parseJson(req, isSumBody);
      if (!parsed.ok) {
        return Response.json({ error: parsed.error }, { status: parsed.status });
      }

      return Response.json({ sum: parsed.data.a + parsed.data.b });
    }

    return new Response("Not Found", { status: 404 });
  },
});

console.log(`Listening on http://localhost:${server.port}`);
