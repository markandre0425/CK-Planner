import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';

process.env.ADMIN_USERNAME = 'test-admin';
process.env.ADMIN_PASSWORD = 'test-admin-password';
process.env.VIEWER_USERNAME = 'test-viewer';
process.env.VIEWER_PASSWORD = 'test-viewer-password';
process.env.SESSION_SECRET = 'test-session-secret-for-generator-auth';
process.env.NODE_ENV = 'test';

const require = createRequire(import.meta.url);
const apiModule = require('../../api/index.js');
const app = apiModule.default || apiModule;

async function loginCookie(baseUrl, username, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  assert.equal(res.status, 200, `Expected login 200 for ${username}, got ${res.status}`);
  const setCookie = res.headers.get('set-cookie');
  assert.ok(setCookie, 'Expected Set-Cookie header from login');
  return setCookie.split(';')[0];
}

test('admin-only /generator gate blocks logged-out and viewer users while allowing admins', async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const adminCookie = await loginCookie(baseUrl, 'test-admin', 'test-admin-password');
    const viewerCookie = await loginCookie(baseUrl, 'test-viewer', 'test-viewer-password');

    // 1. Logged-out GET /generator/ -> 302 to /
    const unauthPage = await fetch(`${baseUrl}/generator/`, { redirect: 'manual' });
    assert.equal(unauthPage.status, 302);
    assert.equal(unauthPage.headers.get('location'), '/');

    // 2. Logged-out GET asset -> 401
    const unauthAsset = await fetch(`${baseUrl}/generator/assets/New%20Receipt.jpeg`, { redirect: 'manual' });
    assert.equal(unauthAsset.status, 401);

    // 3. Viewer GET /generator/ -> 302 to /
    const viewerPage = await fetch(`${baseUrl}/generator/`, {
      headers: { Cookie: viewerCookie },
      redirect: 'manual',
    });
    assert.equal(viewerPage.status, 302);
    assert.equal(viewerPage.headers.get('location'), '/');

    // 4. Viewer GET asset -> 403
    const viewerAsset = await fetch(`${baseUrl}/generator/assets/New%20Receipt.jpeg`, {
      headers: { Cookie: viewerCookie },
      redirect: 'manual',
    });
    assert.equal(viewerAsset.status, 403);

    // 5. Admin GET /generator?guest=Juan -> 302 /generator/?guest=Juan
    const noSlash = await fetch(`${baseUrl}/generator?guest=Juan`, {
      headers: { Cookie: adminCookie },
      redirect: 'manual',
    });
    assert.equal(noSlash.status, 302);
    assert.equal(noSlash.headers.get('location'), '/generator/?guest=Juan');

    // 6. Admin GET /generator/ -> 200 with private, no-store and HTML content
    const adminPage = await fetch(`${baseUrl}/generator/`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(adminPage.status, 200);
    assert.equal(adminPage.headers.get('cache-control'), 'private, no-store');
    const html = await adminPage.text();
    assert.match(html, /CK Transient Inn/);

    // 7. Admin GET all active assets -> 200
    for (const assetPath of [
      '/generator/assets/New%20Receipt.jpeg',
      '/generator/assets/Courtyards%20new%20Authorization_pages-to-jpg-0001.jpg',
      '/generator/assets/Logo/CurrentLogo.png',
      '/generator/assets/Logo/Icons/CK2%20(1)%20Background%20Removed.png',
      '/generator/assets/sala.webp',
    ]) {
      const res = await fetch(`${baseUrl}${assetPath}`, { headers: { Cookie: adminCookie } });
      assert.equal(res.status, 200, `Expected 200 for ${assetPath}, got ${res.status}`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
