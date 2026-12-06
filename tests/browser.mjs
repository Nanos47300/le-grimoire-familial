import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const modulePath = process.env.GRIMOIRE_PLAYWRIGHT;
const { chromium } = await import(modulePath ? pathToFileURL(modulePath) : 'playwright-core');
const project = 'demo-grimoire';
const auth = 'http://127.0.0.1:9099';
const db = 'http://127.0.0.1:8080/v1/projects/' + project + '/databases/(default)/documents';
const password = 'Test-only-password-4';

async function post(url, method, data, admin = false) {
  const response = await fetch(url, {
    method, headers: { 'Content-Type': 'application/json', ...(admin ? { Authorization: 'Bearer owner' } : {}) },
    body: JSON.stringify(data)
  });
  assert.ok(response.ok, await response.clone().text());
  return response.json();
}

async function createInvite() {
  const email = crypto.randomUUID() + '@example.test';
  const account = await post(auth + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=test', 'POST', { email, password });
  await post(auth + '/identitytoolkit.googleapis.com/v1/projects/' + project + '/accounts:update', 'POST',
    { localId: account.localId, emailVerified: true }, true);
  await post(db + '/access/' + account.localId, 'PATCH', { fields: { active: { booleanValue: true } } }, true);
  return email;
}

const server = createServer(async (req, res) => {
  const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (!['index.html', 'sw.js', 'sync.js', 'firebase-config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'].includes(file)) {
    res.writeHead(404).end();
    return;
  }
  let content = await readFile(new URL('../' + file, import.meta.url));
  if (file === 'sync.js') {
    content = content.toString().replace('await client.authSdk.signInWithPopup(client.auth, provider);', 'await client.authSdk.signInWithEmailAndPassword(client.auth, globalThis.testEmail, globalThis.testPassword);').replace('await auth.authStateReady();', `
      authSdk.connectAuthEmulator(auth, '${auth}', { disableWarnings: true });
      fs.connectFirestoreEmulator(fs.getFirestore(client), '127.0.0.1', 8080);
      await auth.authStateReady();
    `);
  }
  if (file === 'firebase-config.js') content = 'export default ' + JSON.stringify({ projectId: project, apiKey: 'test' });
  const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.html') ? 'text/html' :
    file.endsWith('.png') ? 'image/png' : 'application/manifest+json';
  res.writeHead(200, { 'Content-Type': type + (type.startsWith('text/') ? '; charset=utf-8' : '') }).end(content);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.GRIMOIRE_CHROME, headless: true });
  const pc = await browser.newContext({ ignoreHTTPSErrors: true });
  const mobile = await browser.newContext({
    ignoreHTTPSErrors: true, isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 }
  });
  const first = await pc.newPage();
  const second = await mobile.newPage();
  const title = 'Recette fictive ' + crypto.randomUUID();
  const visible = (page, selector, text) => page.locator(selector).filter({ hasText: text }).first().waitFor();
  const settings = page => page.locator('#deviceSettings').click();
  const selectProfile = async page => {
    await page.locator('#profileChoices button').filter({ hasText: 'Arnaud' }).click();
  };
  const recipes = page => page.locator('nav [data-view=recipes]').click();
  const synchronized = page => visible(page, '#syncStatus', 'Bibliothèque synchronisée.');
  async function login(page, email) {
    await settings(page);
    await page.evaluate(({email,password})=>{globalThis.testEmail=email;globalThis.testPassword=password},{email,password});
    await page.locator('#authorizeDevice').click();
    await synchronized(page);
  }
  async function open(page) {
    await recipes(page);
    await page.locator('#results article').filter({ hasText: title }).getByText('Ouvrir la recette').click();
  }
  async function edit(page, story) {
    await page.getByRole('button', { name: 'Modifier', exact: true }).click();
    await page.locator('#story').fill(story);
    await page.locator('#recipeForm button[type=submit]').click();
    await visible(page, '#detailContent', story);
  }

  await Promise.all([first.goto(url), second.goto(url)]);
  await Promise.all([selectProfile(first),selectProfile(second)]);
  await first.locator('nav [data-view=edit]').click();
  await first.locator('#name').fill(title);
  await first.locator('#mediaInput').setInputFiles(fileURLToPath(new URL('../icon-192.png', import.meta.url)));
  await first.locator('#recipeForm button[type=submit]').click();
  await visible(first, '#detailContent', title);
  await first.getByRole('button', { name: '♡ Favori' }).click();
  await first.getByRole('button', { name: '♥ Favori' }).waitFor();
  await settings(first);
  await first.locator('nav [data-view=profiles]').click();
  await first.locator('#familyInput').fill('Membre fictif');
  await first.locator('#saveFamily').click();
  await login(first, await createInvite());
  first.once('dialog', dialog => dialog.accept());
  await first.locator('#syncMigrate').click();
  await visible(first, '#status', 'Copie préparée.');
  await synchronized(first);
  await login(second, await createInvite());
  await visible(second, '#familyMembers', 'Membre fictif');
  await open(second);
  await second.getByRole('button', { name: '♡ Favori' }).waitFor();
  const downloaded = await second.locator('#detailContent img').evaluate(async img => {
    const response = await fetch(img.src);
    return Array.from(new Uint8Array(await response.arrayBuffer()));
  });
  assert.deepEqual(Buffer.from(downloaded), await readFile(new URL('../icon-192.png', import.meta.url)));

  await pc.setOffline(true);
  await open(first);
  await first.getByRole('button', { name: '♥ Favori' }).waitFor();
  await edit(first, 'Version hors ligne');
  await first.reload();
  await selectProfile(first);
  await open(first);
  await visible(first, '#detailContent', 'Version hors ligne');
  await edit(second, 'Version de l’autre compte');
  await settings(second);
  await second.locator('#syncNow').click();
  await synchronized(second);
  await pc.setOffline(false);
  await settings(first);
  await visible(first, '#syncPending', 'Une autre version existe en ligne.');
  first.once('dialog', dialog => dialog.accept());
  await first.getByRole('button', { name: 'Prendre la version en ligne' }).click();
  await synchronized(first);
  await open(first);
  await visible(first, '#detailContent', 'Version de l’autre compte');

  await pc.setOffline(true);
  await edit(first, 'Modification envoyée au retour du réseau');
  await pc.setOffline(false);
  await settings(first);
  await synchronized(first);
  await second.locator('#syncNow').click();
  await synchronized(second);
  await open(second);
  await visible(second, '#detailContent', 'Modification envoyée au retour du réseau');

  await open(first);
  first.once('dialog', dialog => dialog.accept());
  await first.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await settings(first);
  await first.locator('#syncNow').click();
  await synchronized(first);
  await settings(second);
  await second.locator('#syncNow').click();
  await synchronized(second);
  await recipes(second);
  assert.equal(await second.locator('#results article').filter({ hasText: title }).count(), 0);
  await first.locator('#syncLogout').click();
  await open(first);
  console.log('Migration, membres, médias, favoris, hors connexion, conflit et suppression vérifiés dans deux sessions Chrome.');
} finally {
  await browser?.close();
  server.close();
}
