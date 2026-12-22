/* Mode essai de la page « gestion », sans clé : l'album modifié reste dans ce navigateur.
   Le site le lit au même endroit, donc seul cet appareil voit les photos d'essai. */
window.Essai = (() => {
  'use strict';
  const NOM = 'eventente-essai';
  const ouvrir = () => new Promise((ok, non) => {
    const d = indexedDB.open(NOM, 1);
    d.onupgradeneeded = () => d.result.createObjectStore('album');
    d.onsuccess = () => ok(d.result);
    d.onerror = () => non(d.error);
  });
  async function faire(mode, quoi) {
    const base = await ouvrir();
    try {
      return await new Promise((ok, non) => {
        const t = base.transaction('album', mode), r = quoi(t.objectStore('album'));
        t.oncomplete = () => ok(r.result);
        t.onerror = t.onabort = () => non(t.error);
      });
    } finally { base.close(); }
  }
  // Un essai : { fiches, images }, images = les photos ajoutées, rangées par id
  const lire = async () => (localStorage.getItem(NOM) ? faire('readonly', (s) => s.get('album')) : undefined);
  const ecrire = async (essai) => { await faire('readwrite', (s) => s.put(essai, 'album')); localStorage.setItem(NOM, '1'); };
  const effacer = async () => { localStorage.removeItem(NOM); await faire('readwrite', (s) => s.clear()); };

  // Un essai fait avant les groupes n'en a pas : on reprend ceux des vraies photos
  const completer = (fiches, vraies) => fiches.map((f) => (f.groupe ? f : { ...f, groupe: vraies.find((v) => v.id === f.id)?.groupe }));

  // Sur le site : montre l'album d'essai à la place du vrai, et le dit
  async function montrer() {
    const essai = await lire();
    if (!essai) return;
    window.ALBUM = completer(essai.fiches, window.ALBUM ?? []).map((f) => (essai.images.has(f.id) ? { ...f, fichier: URL.createObjectURL(essai.images.get(f.id)) } : f));
    const a = Object.assign(document.createElement('a'), { href: '../gestion/', textContent: 'Photos d’essai, visibles sur cet appareil seulement' });
    a.style.cssText = 'position:fixed;z-index:9;left:0;right:0;bottom:0;padding:0.75rem 1rem;background:#06283a;color:#fff;font-weight:600;text-align:center';
    document.body.append(a);
  }
  return { lire, ecrire, effacer, completer, montrer };
})();
