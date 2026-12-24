import { createApiClient } from './client';

const api = createApiClient('http://api.test', 'customer');
const fetchMock = jest.spyOn(globalThis, 'fetch');
const USER = {
  id: '0b0f0c4e-5d0a-4a39-9f0e-0d3c5f1f2a11',
  name: 'Asha',
  email: 'asha@example.com',
  phone: null,
  roles: ['customer'],
  permissions: [],
};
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

describe('sessions', () => {
  const unauthenticated = { code: 'UNAUTHENTICATED', message: 'Sign in', requestId: 'r' };
  const paths = () => fetchMock.mock.calls.map(([url]) => new URL(String(url)).pathname);

  /** Answers like the API: one token is current, and refreshing issues the next. */
  function fakeServer({ sessionAlive = true } = {}) {
    let current = 0;
    fetchMock.mockImplementation(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('/refresh')) {
        if (!sessionAlive) {
          const error = { ...unauthenticated, code: 'SESSION_ENDED' };
          return new Response(JSON.stringify({ error }), { status: 401 });
        }
        current++;
        return new Response(JSON.stringify({ accessToken: `t${current}`, user: USER }));
      }
      const headers = init?.headers as Record<string, string>;
      return current > 0 && headers.authorization === `Bearer t${current}`
        ? new Response('[]')
        : new Response(JSON.stringify({ error: unauthenticated }), { status: 401 });
    });
  }

  it('renews an expired token once for several requests, then repeats them', async () => {
    fakeServer();
    const client = createApiClient('http://api.test', 'customer');
    await expect(Promise.all([client.listSessions(), client.listSessions()])).resolves.toEqual([
      [],
      [],
    ]);
    expect(paths().filter((path) => path.endsWith('/refresh'))).toHaveLength(1);
  });

  it('reports the end of a session and does not keep retrying', async () => {
    fakeServer({ sessionAlive: false });
    const client = createApiClient('http://api.test', 'customer');
    const ended = jest.fn();
    client.setSessionEndedHandler(ended);
    await expect(client.listSessions()).rejects.toMatchObject({ code: 'SESSION_ENDED' });
    expect(ended).toHaveBeenCalledTimes(1);
    expect(paths()).toHaveLength(2);
  });

  it('does not treat a lost connection as signing out', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    const client = createApiClient('http://api.test', 'customer');
    const ended = jest.fn();
    client.setSessionEndedHandler(ended);
    await expect(client.restoreSession()).rejects.toMatchObject({ code: 'UNREACHABLE' });
    expect(ended).not.toHaveBeenCalled();
  });
});
