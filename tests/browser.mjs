import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const modulePath = process.env.GRIMOIRE_PLAYWRIGHT;
const { chromium } = await import(modulePath ? pathToFileURL(modulePath) : 'playwright-core');
const project = 'demo-grimoire';
const auth = 'http://127.0.0.1:9099';
const db = 'http://127.0.0.1:8080/v1/projects/' + project + '/databases/(default)/documents';
const password = 'Test-only-password-4';
const mediaByPath = new Map();
let uploads = 0;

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
  if (file === 'test-drive' && req.method === 'POST') {
    const parts = [];
    for await (const part of req) parts.push(part);
    const { action, token, recette, media, mime, base64 } = JSON.parse(Buffer.concat(parts));
    let result = { ok: false, erreur: 'Accès refusé' };
    if (token && action === 'upload') {
      uploads++;
      const bytes = Buffer.from(base64, 'base64');
      const id = createHash('sha256').update(bytes).digest('hex') + '_photo.png';
      mediaByPath.set(recette + '/' + id, { ok: true, mime, base64 });
      result = { ok: true, media: id, taille: bytes.length };
    } else if (token && action === 'download') {
      result = mediaByPath.get(recette + '/' + media) ?? { ok: false, erreur: 'Photo introuvable' };
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(result));
    return;
  }
  if (!['index.html', 'sw.js', 'sync.js', 'boulangerie.js', 'firebase-config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'].includes(file) && !/^photos\/[a-z0-9-]+\.webp$/.test(file)) {
    res.writeHead(404).end();
    return;
  }
  let content = await readFile(new URL('../' + file, import.meta.url));
  if (file === 'sync.js') {
    content = content.toString()
      .replace(/const DRIVE_URL = '[^']+';/, "const DRIVE_URL = './test-drive';")
      .replace("=== 'le-grimoire-des-seguis';", "=== 'demo-grimoire';")
      .replace('await client.authSdk.signInWithPopup(client.auth, provider);', 'await client.authSdk.signInWithEmailAndPassword(client.auth, globalThis.testEmail, globalThis.testPassword);').replace('await auth.authStateReady();', `
      authSdk.connectAuthEmulator(auth, '${auth}', { disableWarnings: true });
      fs.connectFirestoreEmulator(fs.getFirestore(client), '127.0.0.1', 8080);
      await auth.authStateReady();
    `);
  }
  if (file === 'firebase-config.js') content = 'export default ' + JSON.stringify({ projectId: project, apiKey: 'test' });
  const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.html') ? 'text/html' :
    file.endsWith('.png') ? 'image/png' : file.endsWith('.webp') ? 'image/webp' : 'application/manifest+json';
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
  const selectProfile = async (page, name = 'Arnaud') => {
    await page.locator('#profileChoices button').filter({ hasText: name }).click();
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
  assert.equal(await first.locator('#cameraInput').getAttribute('capture'), 'environment');
  await first.locator('#cameraInput').setInputFiles(fileURLToPath(new URL('../icon-512.png', import.meta.url)));
  await first.locator('#recipeForm button[type=submit]').click();
  await visible(first, '#detailContent', title);
  await first.getByRole('button', { name: '♡ Favori' }).click();
  await first.getByRole('button', { name: '♥ Favori' }).waitFor();
  await settings(first);
  await first.locator('nav [data-view=profiles]').click();
  const profiles = ['Marie-Claude', 'Bernard', 'Olivier', 'Arnaud', 'Thomas'];
  await first.locator('#familyInput').fill([...profiles, 'Membre fictif'].join(', '));
  await first.locator('#saveFamily').click();
  await login(first, await createInvite());
  first.once('dialog', dialog => dialog.accept());
  await first.locator('#syncMigrate').click();
  await visible(first, '#status', 'Copie préparée.');
  await synchronized(first);
  assert.equal(uploads, 2);
  const response = await fetch(db + '/shared/family/records', { headers: { Authorization: 'Bearer owner' } });
  assert.ok(response.ok);
  const record = (await response.json()).documents.find(doc => doc.fields.payload.stringValue.includes(title));
  assert.equal(record.fields.chunks.integerValue, '0');
  const payload = JSON.parse(record.fields.payload.stringValue);
  assert.equal(payload.mediaStorage, 'drive-v1');
  assert.equal(payload.media.length, 2);
  for (const media of payload.media) assert.match(media.driveId, new RegExp('^' + media.sha256 + '_'));
  await login(second, await createInvite());
  await second.locator('nav [data-view=profiles]').click();
  await visible(second, '#familyMembers', 'Membre fictif');
  for (const name of profiles) {
    await second.locator('#switchProfile').click();
    await selectProfile(second, name);
    await open(second);
    await second.locator('.recipe-gallery .photo-thumb').nth(1).waitFor();
  }
  await second.getByRole('button', { name: '♡ Favori' }).waitFor();
  const downloaded = await second.locator('.recipe-hero img').evaluate(async img => {
    const response = await fetch(img.src);
    return Array.from(new Uint8Array(await response.arrayBuffer()));
  });
  assert.deepEqual(Buffer.from(downloaded), await readFile(new URL('../icon-192.png', import.meta.url)));
  await second.locator('.recipe-gallery .photo-thumb').first().click();
  await second.getByRole('button', { name: 'Suivante' }).click();
  const enlarged = second.locator('.photo-dialog img');
  await enlarged.evaluate(img => img.decode());
  assert.equal(await enlarged.evaluate(img => img.naturalWidth), 512);
  await second.getByRole('button', { name: 'Fermer' }).click();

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
  assert.equal(uploads, 2, 'Les modifications de texte réutilisent les références Drive.');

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

  const [reference] = payload.media;
  const photoBytes = await readFile(new URL('../icon-192.png', import.meta.url));
  async function seedRecord(id, recipe) {
    await post(db + '/shared/family/records/recipe-' + id, 'PATCH', { fields: {
      revision: { integerValue: '1' },
      payload: { stringValue: JSON.stringify(recipe) },
      chunks: { integerValue: '0' },
      updatedAt: { timestampValue: new Date().toISOString() }
    } }, true);
  }
  await seedRecord('a-photo-manquante', { ...payload, name: 'Photo à récupérer', media: [reference] });
  await seedRecord('z-recette-disponible', { ...payload, name: 'Autre recette disponible', media: [] });
  await settings(second);
  await second.locator('#syncNow').click();
  await visible(second, '#syncStatus', 'Photo introuvable');
  await recipes(second);
  await visible(second, '#results article', 'Autre recette disponible');
  mediaByPath.set('a-photo-manquante/' + reference.driveId,
    { ok: true, mime: reference.type, base64: photoBytes.toString('base64') });
  await settings(second);
  await second.locator('#syncNow').click();
  await synchronized(second);
  await recipes(second);
  await visible(second, '#results article', 'Photo à récupérer');

  await settings(first);
  await first.locator('#syncLogout').click();
  await open(first);
  console.log('Photos et références Drive, galerie, cinq profils, reprise après erreur, migration, favoris, mode hors ligne, conflit et suppression vérifiés.');
} finally {
  await browser?.close();
  server.close();
}
