// Count the actual stream too. Content-Length may be absent on proxied requests.
export async function limitedBody(request: Request, limit: number): Promise<Response | null> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Missing body');
  try {
    if (Number(request.headers.get('content-length')) > limit) {
      void reader.cancel().catch(() => {});
      return null;
    }
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(new Uint8Array(value));
    }
    return new Response(new Blob(chunks), {
      headers: { 'Content-Type': request.headers.get('content-type') ?? '' },
    });
  } finally {
    reader.releaseLock();
  }
}

export function acceptsJson(request: Request) {
  return (
    request.headers.get('sec-fetch-site') !== 'cross-site' &&
    request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/json'
  );
}
