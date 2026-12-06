import config from './firebase-config.js';

const DRIVE_URL = 'https://script.google.com/macros/s/AKfycbzZ4t-_uaJrVqcHnB3G84Z7l16dfU81y5yTCsZjqIkqp5i9L8bW26WKATUi71LqjNtU/exec';

async function driveRequest(data) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(DRIVE_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify(data), credentials: 'omit', signal: controller.signal,
      cache: 'no-store', redirect: 'follow'
    });
    if (!response.ok) throw Error('HTTP ' + response.status);
    return await response.json();
  } catch {
    throw Error('Passerelle Drive inaccessible depuis ce navigateur. Vérifie le déploiement et les autorisations.');
  } finally { clearTimeout(timeout); }
}

const CHUNK_SIZE = 384 * 1024;
const MAX_CHUNKS = 16;
const MAX_MEDIA = CHUNK_SIZE * MAX_CHUNKS;
const sdkRoot = 'https://www.gstatic.com/firebasejs/11.10.0/';
const accountKey = config && 'grimoire-account:' + config.projectId;
const requestResult = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function openWorkspace(uid) {
  const request = indexedDB.open('grimoire-sync:' + config.projectId + ':' + uid, 1);
  request.onupgradeneeded = () => request.result.createObjectStore('records', { keyPath: 'key' });
  return requestResult(request);
}

function transaction(db, mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('records', mode);
    const result = action(tx.objectStore('records'));
    tx.oncomplete = () => resolve(result?.result);
    tx.onabort = () => reject(tx.error || Error('Transaction locale annulée.'));
  });
}

async function pack(key, value) {
  let chunks = [];
  let payload = value;
  if (key.startsWith('r:') && value) {
    const total = value.media.reduce((size, item) => size + item.blob.size, 0);
    if (total > MAX_MEDIA) throw Error('Les médias de cette recette dépassent 6 Mio.');
    const combined = new Blob(value.media.map(item => item.blob));
    for (let offset = 0; offset < combined.size; offset += CHUNK_SIZE) {
      chunks.push(new Uint8Array(await combined.slice(offset, offset + CHUNK_SIZE).arrayBuffer()));
    }
    payload = {
      ...value,
      media: value.media.map(({ name, type, blob }) => ({ name, type, size: blob.size }))
    };
  }
  const json = JSON.stringify(payload);
  if (new TextEncoder().encode(json).length > 150000) throw Error('Le texte est trop long pour être synchronisé.');
  return { json, chunks };
}

function unpack(key, json, chunks) {
  const value = JSON.parse(json);
  if (!key.startsWith('r:') || !value) return value;
  if (typeof value.name !== 'string' || !Number.isFinite(value.servings)
      || value.servings < 1 || !Array.isArray(value.ingredients)
      || !value.ingredients.every(i => ['name', 'quantity', 'unit'].every(k => typeof i?.[k] === 'string'))
      || !Array.isArray(value.media)) throw Error('Recette distante invalide.');
  const combined = new Blob(chunks);
  let offset = 0;
  const media = value.media.map(({ name, type, size }) => {
    if (!Number.isSafeInteger(size) || size < 0 || !/^(image|video)\//.test(type)) {
      throw Error('Média distant invalide.');
    }
    const blob = combined.slice(offset, offset + size, type);
    offset += size;
    return { name, type, blob };
  });
  if (offset !== combined.size) throw Error('Médias distants incomplets.');
  return { ...value, id: key.slice(2), media };
}

export async function connect(onChange, onStatus, classics = []) {
  if (!config) return null;
  let uid = localStorage.getItem(accountKey);
  let db = uid ? await openWorkspace(uid) : null;
  let backendPromise;
  let running;
  let rerun = false;
  let listenerOwner = null;
  let unsubscribers = [];
  let remoteTimer = null;
  let switching = false;
  let ready = false;
  const cursors = new Map();
  const entries = () => db ? transaction(db, 'readonly', store => store.getAll()) : [];

  function backend() {
    if (!backendPromise) backendPromise = Promise.all([
      import(sdkRoot + 'firebase-app.js'),
      import(sdkRoot + 'firebase-auth.js'),
      import(sdkRoot + 'firebase-firestore.js')
    ]).then(async ([app, authSdk, fs]) => {
      const client = app.initializeApp(config);
      const auth = authSdk.getAuth(client);
      await auth.authStateReady();
      return { auth, authSdk, fs, cloud: fs.getFirestore(client) };
    }).catch(error => {
      backendPromise = null;
      throw error;
    });
    return backendPromise;
  }

  async function checkAccess({ auth, fs, cloud }, sendVerification) {
    const user = auth.currentUser;
    if (!user) throw Error('Reconnecte-toi pour synchroniser.');
    await user.reload();
    await user.getIdToken(true);
    const access = await fs.getDocFromServer(fs.doc(cloud, 'access', user.uid));
    if (access.data()?.active !== true) throw Error('Ce compte ne dispose pas d’une invitation active.');
    if (!user.emailVerified) {
      if (sendVerification) {
        await sendVerification(user);
        throw Error('Lien de vérification envoyé. Ouvre-le, puis reconnecte-toi.');
      }
      throw Error('Vérifie ton adresse e-mail avant de te connecter.');
    }
    return user.uid;
  }

  function refFor({ fs, cloud }, key, owner) {
    const id = encodeURIComponent(key.slice(2));
    const path = key.startsWith('f:') ? ['personal', owner] : ['shared', 'family'];
    const prefix = key === 'm:family' ? 'members-' : 'recipe-';
    return fs.doc(cloud, ...path, 'records', prefix + id);
  }

  function mutate(key, change) {
    return transaction(db, 'readwrite', store => {
      const get = store.get(key);
      get.onsuccess = () => {
        const next = change(get.result);
        if (next) store.put(next);
      };
    });
  }

  async function stage(items, onlyNew = false) {
    if (!db || switching) throw Error('Espace familial indisponible.');
    for (const [key] of items) {
      if (!/^[rfm]:.{1,190}$/.test(key)) throw Error('Identifiant de recette invalide.');
      encodeURIComponent(key.slice(2));
    }
    let stale = false;
    await transaction(db, 'readwrite', store => {
      for (const [key, value, expected] of items) {
        const get = store.get(key);
        get.onsuccess = () => {
          const previous = get.result;
          if (onlyNew && previous) return;
          const version = previous?.operation ?? previous?.revision ?? null;
          if (expected !== undefined && expected !== version) {
            stale = true;
            return;
          }
          store.put({
            ...previous, key, value, revision: previous?.revision ?? 0,
            operation: crypto.randomUUID(), pending: true
          });
        };
      }
    });
    if (stale) throw Error('Cette recette a changé pendant la modification. Tes saisies sont encore ouvertes. Copie-les avant de rouvrir la recette.');
    void sync();
  }

  async function push(client, owner, row) {
    const { fs, cloud } = client;
    const ref = refFor(client, row.key, owner);
    const { json, chunks } = await pack(row.key, row.value);
    const result = await fs.runTransaction(cloud, async tx => {
      const current = (await tx.get(ref)).data();
      if (current?.operation === row.operation) return { revision: current.revision };
      const revision = current?.revision ?? 0;
      if (revision !== row.revision) return { conflict: true };
      tx.set(ref, {
        revision: revision + 1, operation: row.operation, payload: json,
        chunks: chunks.length, updatedAt: fs.serverTimestamp()
      });
      for (const [i, data] of chunks.entries()) {
        tx.set(fs.doc(ref, 'chunks', String(i)), { data: fs.Bytes.fromUint8Array(data) });
      }
      for (let i = chunks.length; i < (current?.chunks ?? 0); i++) {
        tx.delete(fs.doc(ref, 'chunks', String(i)));
      }
      return { revision: revision + 1 };
    });
    await mutate(row.key, latest => {
      if (!latest || latest.revision !== row.revision) return;
      if (result.conflict) return { ...latest, conflict: true };
      return {
        ...latest, revision: result.revision, conflict: false, error: '',
        pending: latest.operation !== row.operation
      };
    });
  }

  async function decode(client, snapshot, key) {
    const { fs } = client;
    const record = snapshot.data();
    const chunks = await Promise.all(Array.from({ length: record.chunks }, async (_, i) => {
      const part = await fs.getDocFromServer(fs.doc(snapshot.ref, 'chunks', String(i)));
      return part.data()?.data.toUint8Array() ?? new Uint8Array();
    }));
    if (record.chunks) {
      const latest = await fs.getDocFromServer(snapshot.ref);
      if (latest.data()?.revision !== record.revision) throw Error('Médias en cours de modification.');
    }
    return { key, revision: record.revision, value: unpack(key, record.payload, chunks) };
  }

  async function pull(client, owner) {
    const { fs, cloud } = client;
    const cached = new Map((await entries()).map(row => [row.key, row]));
    for (const [scope, id] of [['shared', 'family'], ['personal', owner]]) {
      const collection = fs.collection(cloud, scope, id, 'records');
      const cursor = cursors.get(scope);
      const query = cursor ? fs.query(collection, fs.where('updatedAt', '>=', cursor)) : collection;
      const snapshot = await fs.getDocsFromServer(query);
      let next = cursor;
      for (const document of snapshot.docs) {
        const time = document.data().updatedAt;
        if (time && (!next || time.valueOf() > next.valueOf())) next = time;
        const match = /^(recipe|members)-(.+)$/.exec(document.id);
        if (!match) continue;
        const kind = scope === 'personal' ? 'f' : match[1] === 'members' ? 'm' : 'r';
        const key = kind + ':' + decodeURIComponent(match[2]);
        const local = cached.get(key);
        if (local?.pending || (local?.revision ?? 0) >= document.data().revision) continue;
        const row = await decode(client, document, key);
        await mutate(key, latest => !latest?.pending && (latest?.revision ?? 0) < row.revision ? row : null);
      }
      if (next) cursors.set(scope, next);
    }
  }

  function stopListeners() {
    clearTimeout(remoteTimer);
    remoteTimer = null;
    for (const unsubscribe of unsubscribers) unsubscribe();
    unsubscribers = [];
    listenerOwner = null;
  }

  function listenForChanges(client, owner) {
    if (listenerOwner === owner) return;
    stopListeners();
    listenerOwner = owner;
    const {fs, cloud} = client;
    const changed = snapshot => {
      if (switching || uid !== owner || snapshot.metadata.fromCache || !snapshot.docChanges().length) return;
      clearTimeout(remoteTimer);
      remoteTimer = setTimeout(() => {
        remoteTimer = null;
        if (uid === owner && !switching) void sync();
      }, 400);
    };
    const failed = () => {
      if (listenerOwner === owner) stopListeners();
    };
    for (const [scope, id] of [['shared', 'family'], ['personal', owner]]) {
      unsubscribers.push(fs.onSnapshot(fs.collection(cloud, scope, id, 'records'), changed, failed));
    }
  }

  async function exchange() {
    if (!uid || switching) return;
    ready = false;
    const client = await backend();
    const owner = await checkAccess(client);
    if (owner !== uid || switching) throw Error('Le compte connecté a changé.');
    listenForChanges(client, owner);
    for (const row of await entries()) {
      if (!row.pending || row.conflict) continue;
      try {
        await push(client, owner, row);
      } catch (error) {
        await mutate(row.key, latest => latest?.operation === row.operation
          ? { ...latest, error: error.message } : null);
      }
    }
    await pull(client, owner);
    // Initialisation non destructive : un document existant, même supprimé
    // (payload null), n'est jamais remplacé par une recette de départ.
    const known = new Set((await entries()).map(row => row.key));
    const defaults = classics.filter(recipe => !known.has('r:' + recipe.id));
    if (defaults.length) {
      const { fs, cloud } = client;
      const candidates = await Promise.all(defaults.map(async ({favorite, ...recipe}) => ({
        ref: refFor(client, 'r:' + recipe.id, owner),
        payload: (await pack('r:' + recipe.id, recipe)).json,
        operation: crypto.randomUUID()
      })));
      await fs.runTransaction(cloud, async tx => {
        const snapshots = await Promise.all(candidates.map(candidate => tx.get(candidate.ref)));
        for (const [i, candidate] of candidates.entries()) {
          if (!snapshots[i].exists()) tx.set(candidate.ref, {
            revision: 1, operation: candidate.operation, payload: candidate.payload,
            chunks: 0, updatedAt: fs.serverTimestamp()
          });
        }
      });
      await pull(client, owner);
    }
    ready = true;
    const pending = (await entries()).filter(row => row.pending);
    onStatus(pending.length ? pending.length + ' modification(s) en attente.' : 'Bibliothèque synchronisée.');
  }

  function sync() {
    if (!uid || switching) return running;
    if (running) { rerun = true; return running; }
    if (!navigator.onLine) {
      ready = false;
      onStatus('Hors ligne. Les modifications restent sur cet appareil.');
      return;
    }
    onStatus('Synchronisation en cours…');
    const task = () => exchange();
    running = Promise.resolve(navigator.locks ? navigator.locks.request(accountKey, task) : task())
      .catch(error => {
        ready = false;
        stopListeners();
        onStatus(navigator.onLine ? error.message : 'Hors ligne. Les modifications restent sur cet appareil.');
      })
      .finally(async () => {
        try { await onChange(); }
        finally {
          running = null;
          if (rerun) {
            rerun = false;
            if (uid && !switching && navigator.onLine) queueMicrotask(() => { void sync(); });
          }
        }
      });
    return running;
  }

  addEventListener('online', sync);
  addEventListener('offline', () => {
    ready = false;
    onStatus('Hors ligne. Copie familiale sur cet appareil ; modifications en attente.');
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && navigator.onLine) void sync();
  });
  addEventListener('storage', event => {
    if (event.key === accountKey && event.newValue !== uid) location.reload();
  });
  setInterval(() => { if (!document.hidden && navigator.onLine) void sync(); }, 60000);

  return {
    get active() { return Boolean(uid); },
    get ready() { return ready; },
    entries, stage, sync,
    async authorizeGoogle() {
      if (uid || switching) return;
      switching = true;
      let client;
      try {
        client = await backend();
        await client.authSdk.setPersistence(client.auth, client.authSdk.browserLocalPersistence);
        const provider = new client.authSdk.GoogleAuthProvider();
        provider.setCustomParameters({prompt: 'select_account'});
        await client.authSdk.signInWithPopup(client.auth, provider);
        const owner = await checkAccess(client);
        db = await openWorkspace(owner);
        localStorage.setItem(accountKey, owner);
        uid = owner;
      } catch (error) {
        if (client && !uid) await client.authSdk.signOut(client.auth).catch(()=>{});
        throw error;
      } finally { switching = false; }
      await onChange();
      await sync();
    },
    async testDrive() {
      if (!uid || switching || config.projectId !== 'le-grimoire-des-seguis') throw Error('Connecte-toi au Grimoire familial.');
      const client = await backend();
      if (await checkAccess(client) !== uid) throw Error('Compte incorrect.');
      const denied = await driveRequest({ action: 'ping' });
      if (denied.ok !== false || denied.erreur !== 'Accès refusé') throw Error('Test de sécurité Drive non validé.');
      const token = await client.auth.currentUser.getIdToken();
      const request = async data => {
        const result = await driveRequest({ ...data, token });
        if (result.ok !== true) throw Error('Drive : ' + String(result.erreur || 'réponse invalide'));
        return result;
      };
      await request({ action: 'ping' });
      const recette = '_test-passerelle';
      const base64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
      const uploaded = await request({ action: 'upload', recette, nom: 'test.png', mime: 'image/png', base64 });
      if (typeof uploaded.media !== 'string' || uploaded.taille !== atob(base64).length) throw Error('Enregistrement Drive non validé.');
      const downloaded = await request({ action: 'download', recette, media: uploaded.media });
      if (downloaded.mime !== 'image/png' || downloaded.base64 !== base64) throw Error('Le fichier relu est différent de l’original.');
      return 'Drive : accès protégé, envoi et lecture vérifiés. Image de test dans Recettes/_test-passerelle.';
    },
    async resetPassword(email) {
      const { auth, authSdk } = await backend();
      await authSdk.sendPasswordResetEmail(auth, email);
      onStatus('Si le compte existe, un lien de réinitialisation a été envoyé.');
    },
    async login(email, password, verify = false) {
      if (uid || switching) return;
      switching = true;
      try {
        const client = await backend();
        await client.authSdk.signInWithEmailAndPassword(client.auth, email, password);
        const owner = await checkAccess(client, verify ? client.authSdk.sendEmailVerification : null);
        db = await openWorkspace(owner);
        localStorage.setItem(accountKey, owner);
        uid = owner;
      } finally {
        switching = false;
      }
      await onChange();
      await sync();
    },
    async logout() {
      switching = true;
      try {
        stopListeners();
        rerun = false;
        await running;
        const previous = uid;
        uid = null;
        ready = false;
        cursors.clear();
        db?.close();
        db = null;
        localStorage.removeItem(accountKey);
        if (backendPromise || navigator.onLine) {
          try {
            const client = await backend();
            if (client.auth.currentUser?.uid === previous) await client.authSdk.signOut(client.auth);
          } catch { /* The local workspace is already closed. */ }
        }
      } finally {
        switching = false;
      }
      await onChange();
    },
    async resolve(row, keepLocal) {
      await running;
      const client = await backend();
      const owner = await checkAccess(client);
      if (owner !== uid || switching) throw Error('Le compte connecté a changé.');
      const snapshot = await client.fs.getDocFromServer(refFor(client, row.key, owner));
      const remote = await decode(client, snapshot, row.key);
      await mutate(row.key, latest => latest?.operation !== row.operation ? null
        : keepLocal ? { ...latest, revision: remote.revision, conflict: false, error: '' } : remote);
      await sync();
    }
  };
}
