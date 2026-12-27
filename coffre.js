/* Le coffre : ouvre l'appli chiffrée avec le code, puis la range en entier sur l'appareil.
   Utilisé par la porte (index.html du site) et par l'appli (js/nuage.js) pour ses mises à jour. */
const COFFRE = (() => {
  const PRE = 'retour-japon-', ETAT = PRE + 'etat', ICI = new URL('./', document.baseURI).href;
  const oct = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), enc = s => new TextEncoder().encode(s);
  const b64 = b => { let s = ''; b = new Uint8Array(b); for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s) };
  /* Majuscules, accents, espaces ou tirets : tout est accepté */
  const simple = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).join('-');

  /* La clé reste dans le navigateur, sans pouvoir en être extraite */
  const base = f => new Promise((oui, non) => {
    const q = indexedDB.open('retour-japon', 1); q.onupgradeneeded = () => q.result.createObjectStore('cle'); q.onerror = () => non(q.error);
    q.onsuccess = () => { const t = q.result.transaction('cle', 'readwrite'), r = f(t.objectStore('cle')); t.oncomplete = () => { q.result.close(); oui(r.result) }; t.onerror = () => non(t.error) };
  });
  const garde = () => base(s => s.get('moi')).catch(() => null);

  async function sommaire() { const r = await fetch(ICI + 'coffre/index.json', { cache: 'no-store' }); if (!r.ok) throw new Error('sommaire ' + r.status); return r.json() }
  async function ouvrir(code, ix) {                    // → la clé rangée, ou null si le code est faux
    const S = crypto.subtle, m = await S.importKey('raw', enc(simple(code)), 'PBKDF2', false, ['deriveKey']);
    const k = await S.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: oct(ix.sel), iterations: ix.tours }, m, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    let brut; try { brut = new Uint8Array(await dechiffrer(k, oct(ix.cle))) } catch { return null }
    const ids = {}; for (const n of ['carnet', 'traces']) ids[n] = b64(await S.digest('SHA-256', new Uint8Array([...brut, ...enc(n)]))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
    const moi = { cle: await S.importKey('raw', brut, 'AES-GCM', false, ['encrypt', 'decrypt']), ids }; await base(s => s.put(moi, 'moi')); return moi;
  }
  const dechiffrer = (k, b) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, k, b.subarray(12));
  async function chiffrer(k, b) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, b)), r = new Uint8Array(12 + c.length); r.set(iv); r.set(c, 12); return r }

  async function installe() { try { const r = await (await caches.open(ETAT)).match(ICI + 'actifs'); return r ? await r.json() : null } catch { return null } }
  /* Télécharge seulement les paquets qui ont changé. L'ancienne version sert jusqu'à ce que la nouvelle soit complète. */
  async function installer(moi, ix, avance = () => { }) {
    const a = await installe() || { version: 0, caches: [] }; if (a.version >= ix.version) return [];
    const nom = p => PRE + p.nom + '-' + p.id, L = ix.paquets.filter(p => !a.caches.includes(nom(p))), total = L.reduce((s, p) => s + p.taille, 0); let fait = 0;
    for (const p of L) {
      const r = await fetch(ICI + 'coffre/' + p.id + '.bin'); if (!r.ok) throw new Error(p.nom + ' ' + r.status);
      const bouts = new Uint8Array(p.taille), lec = r.body.getReader(); let n = 0; while (true) { const { done, value } = await lec.read(); if (done) break; bouts.set(value, n); n += value.length; avance((fait + n) / total) }
      if (n !== p.taille) throw new Error(p.nom + ' incomplet'); fait += n;
      const d = new Uint8Array(await dechiffrer(moi.cle, bouts)), lt = new DataView(d.buffer).getUint32(0), F = Object.entries(JSON.parse(new TextDecoder().decode(d.subarray(4, 4 + lt)))), c = await caches.open(nom(p));
      for (let i = 0; i < F.length; i += 40) await Promise.all(F.slice(i, i + 40).map(([f, [o, l, t]]) => c.put(ICI + f, new Response(d.slice(4 + lt + o, 4 + lt + o + l), { headers: { 'Content-Type': t, 'Content-Length': l } }))));
    }
    await (await caches.open(ETAT)).put(ICI + 'actifs', new Response(JSON.stringify({ version: ix.version, caches: ix.paquets.map(nom) }))); return L.map(p => p.nom);
  }
  async function menage() { const a = await installe(); if (a) for (const n of await caches.keys()) if (n.startsWith(PRE) && n !== ETAT && !a.caches.includes(n)) await caches.delete(n) }
  const oublier = () => caches.delete(ETAT);
  return { garde, sommaire, ouvrir, installer, installe, oublier, menage, dechiffrer, chiffrer, oct, b64 };
})();
