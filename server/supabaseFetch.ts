export class SupabaseUpstreamError extends Error {
  readonly status: 502 | 503;

  constructor(message: string, status: 502 | 503 = 502) {
    super(message);
    this.name = 'SupabaseUpstreamError';
    this.status = status;
  }
}

export async function supabaseFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const body = await response.arrayBuffer();
    return new Response(body.byteLength ? body : null, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const message = controller.signal.aborted
      ? 'Supabase request timed out after 10000ms.'
      : `Supabase request failed: ${reason}`;
    throw new SupabaseUpstreamError(message, 503);
  } finally {
    clearTimeout(timeout);
  }
}

export async function assertSupabaseOk(response: Response, operation = 'request'): Promise<void> {
  if (response.ok) return;
  const details = await response.text().catch(() => '');
  const suffix = details ? `: ${details.slice(0, 160)}` : '';
  throw new SupabaseUpstreamError(`Supabase ${operation} failed (${response.status})${suffix}`, 502);
}

export async function parseSupabaseJson<T>(response: Response, operation: string): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new SupabaseUpstreamError(`Supabase ${operation} returned invalid JSON.`, 502);
  }
}
