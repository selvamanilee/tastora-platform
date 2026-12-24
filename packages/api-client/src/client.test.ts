import { createApiClient } from './client';

const api = createApiClient('http://api.test');
const fetchMock = jest.spyOn(globalThis, 'fetch');
const respond = (body: string, status = 200) =>
  fetchMock.mockResolvedValueOnce(new Response(body, { status }));

afterEach(() => fetchMock.mockReset());

describe('createApiClient', () => {
  it('requests the versioned path and returns validated data', async () => {
    const cuisines = [
      { id: '0b0f0c4e-5d0a-4a39-9f0e-0d3c5f1f2a11', name: 'Biryani', slug: 'biryani' },
    ];
    respond(JSON.stringify(cuisines));
    await expect(api.listCuisines()).resolves.toEqual(cuisines);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('http://api.test/api/v1/cuisines');
  });

  it('surfaces the API’s own error', async () => {
    const error = { code: 'TOO_MANY_REQUESTS', message: 'Slow down', requestId: 'r1' };
    respond(JSON.stringify({ error }), 429);
    await expect(api.listCuisines()).rejects.toMatchObject({ ...error, status: 429 });
  });

  it.each([
    ['HTML from a proxy', '<html>Bad gateway</html>', 502],
    ['data of the wrong shape', '[{"id":1}]', 200],
  ])('reports %s as a bad response', async (_, body, status) => {
    respond(body, status);
    await expect(api.listCuisines()).rejects.toMatchObject({ code: 'BAD_RESPONSE', status });
  });

  it('reports a network failure as unreachable', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(api.getStatus()).rejects.toMatchObject({ code: 'UNREACHABLE' });
  });

  it('lets a deliberate cancellation through unchanged', async () => {
    const controller = new AbortController();
    controller.abort();
    fetchMock.mockRejectedValueOnce(controller.signal.reason);
    await expect(api.getStatus(controller.signal)).rejects.toBe(controller.signal.reason);
  });
});
