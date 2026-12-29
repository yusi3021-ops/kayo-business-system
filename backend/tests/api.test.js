const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../src/app');

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('API health endpoint responds 200 OK', async () => {
  const { server, baseUrl } = await startServer();
  try {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'kayo-business-system');
  } finally {
    server.close();
  }
});

test('Root endpoint returns Kayo Business System metadata', async () => {
  const { server, baseUrl } = await startServer();
  try {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.name, 'Kayo Business System API');
    assert.equal(body.currency, 'ETB');
    assert.equal(body.database, 'MongoDB Atlas');
  } finally {
    server.close();
  }
});

test('Protected endpoints reject unauthenticated requests with 401', async () => {
  const { server, baseUrl } = await startServer();
  try {
    const protectedPaths = [
      '/api/dashboard/admin',
      '/api/dashboard/cashier',
      '/api/dashboard/stock',
      '/api/products',
      '/api/sales',
      '/api/commissions',
      '/api/reports/financial',
      '/api/settings',
      '/api/audit-logs',
    ];
    for (const p of protectedPaths) {
      const res = await fetch(`${baseUrl}${p}`);
      assert.equal(res.status, 401, `Expected 401 for ${p}, got ${res.status}`);
    }
  } finally {
    server.close();
  }
});

test('Unknown non-API route returns 404 JSON and unknown /api route fails closed with 401', async () => {
  const { server, baseUrl } = await startServer();
  try {
    const resOuter = await fetch(`${baseUrl}/does-not-exist`);
    assert.equal(resOuter.status, 404);
    const body = await resOuter.json();
    assert.equal(body.success, false);

    const resApi = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(resApi.status, 401);
  } finally {
    server.close();
  }
});
