// What happens to a request before the helpdesk sees it.

const withoutQuery = (value: string) => {
  try {
    const url = new URL(value);
    return url.origin + url.pathname;
  } catch {
    return "";
  }
};

/**
 * The widget sends the page address and recent page errors along with a new
 * request. Our addresses can carry sign-in, invitation and claim codes, so only
 * the path is kept and the errors are dropped.
 */
export function scrubContext(body: unknown): unknown {
  if (!body || typeof body !== "object") return body;
  const context = (body as { context?: unknown }).context;
  if (!context || typeof context !== "object") return body;
  const { url, errors: _errors, ...rest } = context as Record<string, unknown>;
  return {
    ...body,
    context:
      typeof url === "string" ? { ...rest, url: withoutQuery(url) } : rest,
  };
}

/** The site reaches the function at /api/helpdesk/*; the function sees /helpdesk/*. */
export function deskPath(pathname: string): string {
  return pathname.replace(
    /^(\/functions\/v1)?\/helpdesk(?=\/|$)/,
    "/api/helpdesk",
  );
}

export async function prepare(
  request: Request,
  siteUrl: string,
): Promise<Request> {
  const seen = new URL(request.url);
  const url = new URL(deskPath(seen.pathname) + seen.search, siteUrl);
  const headers = new Headers(request.headers);
  const init: RequestInit & { duplex?: "half" } = {
    method: request.method,
    headers,
  };
  if (request.method === "GET" || request.method === "HEAD")
    return new Request(url, init);
  if (
    /\/widget\/conversations\/?$/.test(url.pathname) &&
    headers.get("content-type")?.includes("json")
  ) {
    const text = await request.text();
    let body = text;
    try {
      body = JSON.stringify(scrubContext(JSON.parse(text)));
    } catch {
      // Not JSON after all: the helpdesk refuses it.
    }
    headers.delete("content-length");
    return new Request(url, { ...init, body });
  }
  init.body = request.body;
  init.duplex = "half";
  return new Request(url, init);
}
