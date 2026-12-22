/* Gestion des photos de l'album « Déjà montées ».
   Il n'y a pas de serveur : la page lit et écrit directement dans le dépôt GitHub du site,
   avec la clé que l'utilisateur colle. Chaque « Mettre en ligne » fait un seul commit sur main,
   puis GitHub Pages republie le site.
   Sans clé, la page s'ouvre en mode essai : tout marche, mais reste dans ce navigateur (essai.js). */
(() => {
  'use strict';
  const API = 'https://api.github.com';
  const DEPOT = 'Ice-S-pice/eventente';
  const BRANCHE = 'main';
  const ALBUM = 'photos/album.js';
  const COTE_MAX = 1600; // pixels, côté le plus long des photos ajoutées
  const RANGEMENT = 'eventente-cle';

  const $ = (id) => document.getElementById(id);
  const entree = $('entree'), gestion = $('gestion'), liste = $('photos'), barre = $('barre'), etat = $('etat');
  const annuler = $('annuler'), publier = $('publier'), sortir = $('sortir'), avecCle = $('avec-cle'), refus = $('refus');

  let cle = '';
  let essai = false;     // sans clé : rien ne part sur GitHub
  let images = new Map(); // photos ajoutées pendant un essai, par id
  let texteEnLigne = ''; // photos/album.js tel que lu : sert à voir si quelqu'un d'autre l'a changé
  let enLigne = [];      // les photos publiées
  let photos = [];       // les photos à l'écran : { f, enlevee, nouveau, vue, el }
  let occupe = false;
  let suivi = null;      // la publication dont on attend l'arrivée en ligne

  // Pas de gestion affichée dans la page de quelqu'un d'autre
  if (window.top !== window.self) return;

  /* ---------- GitHub ---------- */
  class Souci extends Error { constructor(message, code) { super(message); this.code = code; } }

  async function api(methode, chemin, corps) {
    let r;
    try {
      r = await fetch(`${API}/repos/${DEPOT}/${chemin}`, {
        method: methode,
        cache: 'no-store',
        headers: { Authorization: `Bearer ${cle}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(corps && { 'Content-Type': 'application/json' }) },
        body: corps && JSON.stringify(corps),
      });
    } catch { throw new Souci('Pas de connexion à GitHub. Vérifiez internet, puis réessayez.', 0); }
    if (r.ok) return r.json();
    if (r.status === 401) throw new Souci('Cette clé n’est pas valable, ou elle a expiré.', 401);
    if (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0') throw new Souci('Trop de demandes à GitHub. Réessayez dans une heure.', 429);
    if (r.status === 403 || r.status === 404) throw new Souci('Cette clé ne peut pas changer le site. Vérifiez « eventente » et « Contents : Read and write ».', r.status);
    throw new Souci(`GitHub n’a pas accepté la demande (${r.status}). Réessayez dans un moment.`, r.status);
  }
  const tete = async () => (await api('GET', `git/ref/heads/${BRANCHE}`)).object.sha;
  async function lireAlbum(commit) {
    const { content } = await api('GET', `contents/${ALBUM}?ref=${commit}`);
    return new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
  }
  const comprendre = (texte) => JSON.parse(texte.replace(/^\s*window\.ALBUM\s*=\s*/, '').replace(/;?\s*$/, ''));
  const ecrire = (fiches) => (fiches.length ? `window.ALBUM = [\n${fiches.map((f) => `  ${JSON.stringify(f)}`).join(',\n')}\n];\n` : 'window.ALBUM = [];\n');

  /* ---------- Connexion ---------- */
  const memoire = (quoi) => { try { return quoi(); } catch { return null; } }; // navigation privée : stockage parfois refusé
  function oublier() { memoire(() => localStorage.removeItem(RANGEMENT)); memoire(() => sessionStorage.removeItem(RANGEMENT)); cle = ''; }
  function montrerEntree(message = '') {
    gestion.hidden = barre.hidden = sortir.hidden = avecCle.hidden = true;
    entree.hidden = false;
    refus.textContent = message;
  }

  function montrerPhotos() {
    entree.hidden = true;
    gestion.hidden = false;
    sortir.hidden = essai;
    avecCle.hidden = $('essai').hidden = !essai;
    publier.textContent = essai ? 'Enregistrer l’essai' : 'Mettre en ligne';
  }
  async function ouvrir() {
    const commit = await tete();
    const texte = await lireAlbum(commit);
    essai = false;
    images = new Map();
    texteEnLigne = texte;
    enLigne = comprendre(texte);
    remettre(commit);
    montrerPhotos();
  }
  async function ouvrirEssai() {
    const garde = await window.Essai.lire().catch(() => null);
    const r = garde ? null : await fetch(`../${ALBUM}?${Date.now()}`, { cache: 'no-store' }).catch(() => null);
    if (!garde && !r?.ok) throw new Souci('La liste des photos ne se charge pas. Vérifiez internet, puis rechargez la page.', 0);
    essai = true;
    images = garde?.images ?? new Map();
    enLigne = garde?.fiches ?? comprendre(await r.text());
    remettre(BRANCHE);
    montrerPhotos();
    $('effacer').hidden = !garde;
  }
  const direSouci = (x) => (x instanceof Souci ? x.message : 'La liste des photos est illisible.');

  $('connexion').addEventListener('submit', async (e) => {
    e.preventDefault();
    const bouton = e.submitter ?? e.target.querySelector('[type=submit]');
    cle = $('cle').value.trim();
    refus.textContent = '';
    bouton.disabled = true;
    try {
      // Seule une vraie écriture dit si la clé peut écrire : ce petit bout de texte n'est rattaché à rien, le site ne change pas
      await api('POST', 'git/blobs', { content: 'essai', encoding: 'utf-8' });
      await ouvrir();
      await window.Essai.effacer().catch(() => {}); // le site montre de nouveau les vraies photos
      memoire(() => ($('rester').checked ? localStorage : sessionStorage).setItem(RANGEMENT, cle));
      $('cle').value = '';
    } catch (x) { cle = ''; refus.textContent = direSouci(x); }
    bouton.disabled = false;
  });
  sortir.addEventListener('click', () => {
    if (changements().length && !confirm('Vos changements ne sont pas en ligne. Se déconnecter quand même ?')) return;
    vider(); suivi = null; oublier(); montrerEntree();
  });
  avecCle.addEventListener('click', async () => {
    const garde = await window.Essai.lire().catch(() => null);
    if ((garde || changements().length) && !confirm('Avec une clé, vous repartez des vraies photos : votre essai sera effacé. Continuer ?')) return;
    vider(); enLigne = []; suivi = null; montrerEntree();
  });
  $('sans-cle').addEventListener('click', () => ouvrirEssai().catch((x) => { refus.textContent = direSouci(x); }));
  $('effacer').addEventListener('click', async () => {
    if (!confirm('Effacer l’essai et revenir aux vraies photos ?')) return;
    await window.Essai.effacer().catch(() => {});
    suivi = null;
    ouvrirEssai().catch((x) => montrerEntree(direSouci(x)));
  });

  /* ---------- Les photos à l'écran ---------- */
  function vider() { photos.forEach((p) => p.nouveau && URL.revokeObjectURL(p.vue)); photos = []; liste.replaceChildren(); }
  function remettre(commit) {
    vider();
    photos = enLigne.map((f) => fiche({ f: { ...f }, vue: images.has(f.id) ? URL.createObjectURL(images.get(f.id)) : `../${f.fichier}`, secours: `https://raw.githubusercontent.com/${DEPOT}/${commit}/${f.fichier}` }));
    ranger();
  }

  function fiche(p) {
    const el = $('modele').content.firstElementChild.cloneNode(true);
    const img = el.querySelector('img');
    p.el = el;
    // Une photo tout juste publiée n'est pas encore sur le site : on la prend alors dans le dépôt
    if (p.secours) img.addEventListener('error', () => { img.src = p.secours; }, { once: true });
    img.loading = 'lazy';
    img.src = p.vue;
    if (p.f.cadrage) img.style.objectPosition = p.f.cadrage;
    el.querySelectorAll('[data-champ]').forEach((c) => {
      c.value = p.f[c.dataset.champ] ?? '';
      c.addEventListener('input', () => { p.f[c.dataset.champ] = c.value.replace(/\s+/g, ' ').trim(); dire(); });
    });
    el.querySelectorAll('[data-pas]').forEach((b) => b.addEventListener('click', () => {
      deplacer(p, gardees().indexOf(p) + Number(b.dataset.pas));
      (b.disabled ? el.querySelector('select') : b).focus();
    }));
    const place = el.querySelector('select');
    place.addEventListener('change', () => { deplacer(p, Number(place.value)); place.focus(); el.scrollIntoView({ block: 'nearest' }); });
    el.querySelector('[data-enlever]').addEventListener('click', () => { p.enlevee = !p.enlevee; ranger(); el.querySelector('[data-enlever]').focus(); });
    return p;
  }

  const gardees = () => photos.filter((p) => !p.enlevee);
  function deplacer(p, vers) {
    const g = gardees(), cible = g[vers];
    if (!cible || cible === p) return;
    const apres = vers > g.indexOf(p);
    photos.splice(photos.indexOf(p), 1);
    photos.splice(photos.indexOf(cible) + (apres ? 1 : 0), 0, p);
    ranger();
  }

  // Remet chaque photo à sa place et met à jour les numéros
  function ranger() {
    const g = gardees();
    photos.forEach((p, i) => {
      if (liste.children[i] !== p.el) liste.insertBefore(p.el, liste.children[i] ?? null);
      const n = g.indexOf(p), nom = p.f.titre || 'cette photo', place = p.el.querySelector('select');
      p.el.classList.toggle('photo--enlevee', !!p.enlevee);
      p.el.querySelector('.photo__marque').textContent = p.enlevee ? 'Sera enlevée' : p.nouveau ? 'Nouvelle' : '';
      const enlever = p.el.querySelector('[data-enlever]');
      enlever.textContent = p.enlevee ? 'Remettre' : 'Enlever';
      enlever.setAttribute('aria-label', `${enlever.textContent} ${nom}`);
      if (place.options.length !== g.length) place.replaceChildren(...g.map((_, k) => new Option(k + 1, k)));
      if (n >= 0) place.value = n;
      const [avant, apres] = p.el.querySelectorAll('[data-pas]');
      avant.disabled = n <= 0; apres.disabled = n === g.length - 1;
      avant.setAttribute('aria-label', `Avancer ${nom}`); apres.setAttribute('aria-label', `Reculer ${nom}`);
    });
    dire();
  }

  /* ---------- Ce qui a changé ---------- */
  const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
  function changements() {
    const mots = [], g = gardees(), avant = new Map(enLigne.map((f) => [f.id, f]));
    const ajoutees = g.filter((p) => p.nouveau).length;
    const enlevees = photos.filter((p) => p.enlevee && !p.nouveau).length;
    const textes = g.filter((p) => !p.nouveau && ['titre', 'detail', 'description'].some((c) => (p.f[c] ?? '') !== (avant.get(p.f.id)[c] ?? ''))).length;
    const restent = new Set(g.map((p) => p.f.id));
    const ordre = g.filter((p) => !p.nouveau).map((p) => p.f.id).join() !== enLigne.filter((f) => restent.has(f.id)).map((f) => f.id).join()
      || g.some((p, i) => p.nouveau && g.slice(i).some((q) => !q.nouveau));
    if (ajoutees) mots.push(pluriel(ajoutees, 'photo ajoutée', 'photos ajoutées'));
    if (enlevees) mots.push(pluriel(enlevees, 'photo enlevée', 'photos enlevées'));
    if (textes) mots.push(pluriel(textes, 'texte changé', 'textes changés'));
    if (ordre) mots.push('ordre changé');
    return mots;
  }
  function message(texte, { boutons = false, erreur = false } = {}) {
    etat.textContent = texte;
    annuler.hidden = publier.hidden = !boutons;
    barre.classList.toggle('barre--erreur', erreur);
    barre.hidden = !texte;
  }
  function dire() {
    const n = gardees().length, mots = changements();
    $('compte').textContent = pluriel(n, 'photo', 'photos');
    $('vide').hidden = photos.length > 0;
    if (occupe) return;
    if (mots.length) { suivi = null; message(`${essai ? 'Pas encore enregistré' : 'Pas encore en ligne'} : ${mots.join(', ')}.`, { boutons: true }); }
    else if (!suivi) message('');
  }
  annuler.addEventListener('click', async () => {
    if (!confirm('Annuler tous les changements ?')) return;
    remettre(BRANCHE);
  });
  window.addEventListener('beforeunload', (e) => { if (occupe || changements().length) e.preventDefault(); });

  /* ---------- Ajouter ---------- */
  // Réduit la photo et la réencode : plus légère, et sans le lieu GPS que les téléphones y inscrivent
  async function preparer(fichier) {
    const image = await createImageBitmap(fichier, { imageOrientation: 'from-image' });
    const k = Math.min(1, COTE_MAX / Math.max(image.width, image.height));
    const toile = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(image.width * k)), height: Math.max(1, Math.round(image.height * k)) });
    const c = toile.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, toile.width, toile.height);
    c.imageSmoothingQuality = 'high';
    c.drawImage(image, 0, 0, toile.width, toile.height);
    image.close();
    const en = (type) => new Promise((ok) => toile.toBlob(ok, type, 0.82));
    let blob = await en('image/webp');
    if (blob?.type !== 'image/webp') blob = await en('image/jpeg'); // Safari n'écrit pas le WebP
    if (!blob) throw new Error();
    return blob;
  }
  async function ajouter(fichiers) {
    if (occupe || gestion.hidden) return;
    occupe = true;
    const ratees = [];
    let premiere = null;
    message(`Préparation de ${pluriel(fichiers.length, 'photo', 'photos')}…`);
    for (const fichier of fichiers) {
      try {
        const blob = await preparer(fichier);
        const id = `p${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 8)}`;
        const p = fiche({ f: { id, fichier: `photos/${id}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`, titre: '', detail: '', description: '', cadrage: '' }, nouveau: blob, vue: URL.createObjectURL(blob) });
        photos.push(p);
        premiere ??= p;
      } catch { ratees.push(fichier.name); }
    }
    occupe = false;
    ranger();
    if (premiere) { premiere.el.scrollIntoView({ block: 'center' }); premiere.el.querySelector('input').focus({ preventScroll: true }); }
    if (ratees.length) message(`Impossible de lire ${ratees.join(', ')}. Essayez en JPG ou en PNG.`, { boutons: changements().length > 0, erreur: true });
  }
  $('fichiers').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) ajouter(f); });
  window.addEventListener('dragover', (e) => { if (!gestion.hidden && e.dataTransfer.types.includes('Files')) { e.preventDefault(); document.body.classList.add('depose'); } });
  window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('depose'); });
  window.addEventListener('drop', (e) => {
    document.body.classList.remove('depose');
    if (gestion.hidden || !e.dataTransfer.files.length) return;
    e.preventDefault();
    ajouter([...e.dataTransfer.files]);
  });

  /* ---------- Mettre en ligne ---------- */
  const base64 = (blob) => new Promise((ok, non) => {
    const l = new FileReader();
    l.onload = () => ok(l.result.slice(l.result.indexOf(',') + 1));
    l.onerror = () => non(new Souci('Une photo n’a pas pu être lue.', 0));
    l.readAsDataURL(blob);
  });

  async function envoyer() {
    const mots = changements(), g = gardees(), fiches = g.map((p) => p.f), texte = ecrire(fiches);
    const nouvelles = g.filter((p) => p.nouveau);
    const verifier = async () => {
      const commit = await tete();
      const lu = await lireAlbum(commit);
      if (lu === texte) return null; // déjà enregistré : la réponse d'un essai précédent s'était perdue
      if (lu !== texteEnLigne) throw new Souci('Les photos ont été changées ailleurs entre-temps. Rechargez la page pour repartir de la dernière version.', 409);
      return commit;
    };
    let parent = await verifier();
    const arbre = [{ path: ALBUM, mode: '100644', type: 'blob', content: texte }];
    for (const [i, p] of nouvelles.entries()) {
      message(`Envoi de la photo ${i + 1} sur ${nouvelles.length}…`);
      p.sha ??= (await api('POST', 'git/blobs', { content: await base64(p.nouveau), encoding: 'base64' })).sha;
      arbre.push({ path: p.f.fichier, mode: '100644', type: 'blob', sha: p.sha });
    }
    const utiles = new Set(fiches.map((f) => f.fichier));
    enLigne.forEach((f) => { if (f.fichier.startsWith('photos/') && !utiles.has(f.fichier)) arbre.push({ path: f.fichier, mode: '100644', type: 'blob', sha: null }); });
    message('Mise en ligne…');
    // Si le site a bougé pendant l'envoi (un autre fichier), on refait l'enregistrement par-dessus, sans rien écraser
    for (let essai = 1; parent && (parent = await verifier()); essai++) {
      const base = (await api('GET', `git/commits/${parent}`)).tree.sha;
      const { sha: tree } = await api('POST', 'git/trees', { base_tree: base, tree: arbre });
      const { sha } = await api('POST', 'git/commits', { message: `Photos : ${mots.join(', ')}`, tree, parents: [parent] });
      try { await api('PATCH', `git/refs/heads/${BRANCHE}`, { sha, force: false }); break; }
      catch (x) { if (x.code !== 422 || essai === 3) throw x; }
    }
    texteEnLigne = texte;
    valider();
  }

  async function enregistrerEssai() {
    const g = gardees(), restent = new Map();
    g.forEach((p) => { const image = p.nouveau ?? images.get(p.f.id); if (image) restent.set(p.f.id, image); });
    try { await window.Essai.ecrire({ fiches: g.map((p) => ({ ...p.f })), images: restent }); }
    catch { throw new Souci('Ce navigateur refuse de garder l’essai. Quittez la navigation privée, puis réessayez.', 0); }
    images = restent;
    valider();
    $('effacer').hidden = false;
  }

  // Ce qui est à l'écran devient la version de référence
  function valider() {
    const g = gardees();
    enLigne = g.map((p) => ({ ...p.f }));
    photos.filter((p) => p.enlevee).forEach((p) => { p.el.remove(); if (p.nouveau) URL.revokeObjectURL(p.vue); });
    photos = g;
    photos.forEach((p) => { p.nouveau = null; });
  }

  // GitHub met une à deux minutes à republier : on regarde le vrai site jusqu'à y voir la nouvelle liste
  async function suivre(texte) {
    const moi = suivi = {}, fin = Date.now() + 6 * 60e3;
    message('Enregistré. Le site se met à jour, comptez une à deux minutes…');
    while (Date.now() < fin) {
      await new Promise((ok) => setTimeout(ok, 5000));
      if (moi !== suivi) return;
      const vu = await fetch(`../${ALBUM}?${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).catch(() => '');
      if (moi !== suivi) return;
      if (vu === texte) { message('C’est en ligne.'); return; }
    }
    message('Enregistré, mais le site tarde à se mettre à jour. Regardez-le dans quelques minutes.');
  }

  publier.addEventListener('click', async () => {
    if (occupe) return;
    occupe = true;
    gestion.inert = true;
    suivi = null;
    message(essai ? 'Enregistrement…' : 'Vérification…');
    let souci = null;
    try { await (essai ? enregistrerEssai() : envoyer()); } catch (x) { souci = x.code === 0 || x.code === 409 ? x.message : `${x instanceof Souci ? x.message : 'La mise en ligne n’a pas marché. Réessayez.'} Rien n’a changé sur le site.`; }
    occupe = false;
    gestion.inert = false;
    ranger();
    if (souci) message(souci, { boutons: true, erreur: true });
    else if (essai) { suivi = {}; message('Essai enregistré. Cliquez sur « Voir le site » pour regarder.'); }
    else suivre(texteEnLigne);
  });

  /* ---------- Départ ---------- */
  cle = memoire(() => localStorage.getItem(RANGEMENT)) ?? memoire(() => sessionStorage.getItem(RANGEMENT)) ?? '';
  if (!cle) ouvrirEssai().catch((x) => montrerEntree(direSouci(x)));
  else ouvrir().catch((x) => {
    if (x.code === 401) oublier();
    montrerEntree(direSouci(x));
  });
})();
