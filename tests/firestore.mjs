import assert from 'node:assert/strict';

const project = 'demo-grimoire';
const emulator = 'http://127.0.0.1:8080';
const database = 'projects/' + project + '/databases/(default)';
const root = emulator + '/v1/' + database + '/documents';
const recipe = 'shared/family/records/recipe-test';
const favorite = uid => 'personal/' + uid + '/records/recipe-test';
const encoded = value => Buffer.from(JSON.stringify(value)).toString('base64url');
function token(uid, verified = true) {
  const now = Math.floor(Date.now() / 1000);
  return encoded({ alg: 'none', typ: 'JWT' }) + '.' + encoded({
    iss: 'https://securetoken.google.com/' + project, aud: project,
    sub: uid, user_id: uid, exp: now + 3600, iat: now,
    email_verified: verified, firebase: { sign_in_provider: 'password' }
  }) + '.';
}
async function request(path, { method = 'GET', body, auth, status = 200 } = {}) {
  const response = await fetch(path, {
    method, headers: {
      ...(auth ? { Authorization: 'Bearer ' + auth } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {})
    }, body: body && JSON.stringify(body)
  });
  const content = await response.text();
  assert.equal(response.status, status, content);
  return content && JSON.parse(content);
}
const member = token('invitee-one');
const guest = token('invitee-two');
const outsider = token('outsider');
const unverified = token('invitee-one', false);
const owner = 'owner';
const two = revision => ({ integerValue: String(revision) });
const name = path => database + '/documents/' + path;
const write = (path, revision, payload, chunks = 0) => ({
  update: {
    name: name(path), fields: {
      revision: two(revision), chunks: two(chunks), payload: { stringValue: payload },
      operation: { stringValue: 'b88817f3-52f3-4f4a-81eb-2d1697508fd5' }
    }
  },
  updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }]
});
const commit = (auth, writes, status) => request(root + ':commit', {
  method: 'POST', auth, body: { writes }, status
});
const chunk = {
  update: { name: name(recipe + '/chunks/0'), fields: { data: { bytesValue: 'YWJj' } } }
};

await request(emulator + '/emulator/v1/' + database + '/documents', { method: 'DELETE' });
for (const uid of ['invitee-one', 'invitee-two']) {
  await request(root + '/access/' + uid, {
    method: 'PATCH', auth: owner, body: { fields: { active: { booleanValue: true } } }
  });
}
for (const auth of [undefined, outsider, unverified]) {
  await request(root + '/shared/family/records', { auth, status: 403 });
  await commit(auth, [write(recipe, 1, '{}')], 403);
}
await request(root + '/access/invitee-one', { auth: outsider, status: 403 });
await request(root + '/access/outsider', {
  method: 'PATCH', auth: outsider, body: { fields: { active: { booleanValue: true } } }, status: 403
});
await commit(member, [write(recipe, 1, '{}', 1), chunk]);
await request(root + '/' + recipe + '/chunks/0', { auth: guest });
await request(root + '/' + recipe + '/chunks/0', { auth: outsider, status: 403 });
await commit(member, [chunk], 403);
await commit(guest, [write(recipe, 1, '{}')], 403);
await commit(guest, [write(recipe, 2, 'x'.repeat(150001))], 403);
await commit(guest, [write(recipe, 2, 'null'), { delete: name(recipe + '/chunks/0') }]);
await request(root + '/' + recipe + '/chunks/0', { auth: member, status: 404 });
await commit(member, [write(favorite('invitee-one'), 1, 'true')]);
await request(root + '/' + favorite('invitee-one'), { auth: member });
await request(root + '/' + favorite('invitee-one'), { auth: guest, status: 403 });
await commit(guest, [write(favorite('invitee-one'), 2, 'false')], 403);
await commit(member, [write(favorite('invitee-one'), 2, '{}')], 403);
await request(root + '/access/invitee-two', { method: 'DELETE', auth: owner });
await request(root + '/' + recipe, { auth: guest, status: 403 });
console.log('Règles Firestore vérifiées sur l’émulateur.');
