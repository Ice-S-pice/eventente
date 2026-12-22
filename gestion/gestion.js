/* Gestion des photos de l'album du site, rangées par groupe (photos/groupes.js).
   Pensée pour quelqu'un qui n'est pas à l'aise avec l'ordinateur : une question par écran.
     1. les groupes   2. les photos d'un groupe (adresse #chantiers)   3. une photo (fenêtre)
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
  const GROUPES = window.GROUPES;

  const $ = (id) => document.getElementById(id);
  const accueil = $('accueil'), vue = $('vue'), entree = $('entree'), liste = $('photos'), pied = $('pied');
  const barre = $('barre'), etat = $('etat'), annuler = $('annuler'), publier = $('publier'), regarder = $('regarder');
  const fenetre = $('fiche'), refus = $('refus');

  let cle = '';
  let essai = false;      // sans clé : rien ne part sur GitHub
  let images = new Map(); // photos ajoutées pendant un essai, par id
  let texteEnLigne = '';  // photos/album.js tel que lu : sert à voir si quelqu'un d'autre l'a changé
  let enLigne = [];       // les photos publiées (ou le dernier essai enregistré)
  let photos = [];        // les photos à l'écran : { f, enlevee, nouveau, vue, secours, el }
  let pret = false;       // les photos sont chargées
  let groupe = null;      // le groupe ouvert, ou null sur l'écran des groupes
  let ouverte = null;     // la photo ouverte dans la fenêtre
  let occupe = false;
  let suivi = null;       // la publication dont on attend l'arrivée en ligne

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
    } catch { throw new Souci('Internet ne répond pas. Vérifiez la connexion, puis réessayez.', 0); }
    if (r.ok) return r.json();
    if (r.status === 401) throw new Souci('Cette clé n’est pas valable, ou elle a expiré.', 401);
    if (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0') throw new Souci('Trop de demandes en peu de temps. Réessayez dans une heure.', 429);
    if (r.status === 403 || r.status === 404) throw new Souci('Cette clé ne peut pas changer le site. Vérifiez «\u00a0eventente\u00a0» et «\u00a0Contents\u00a0: Read and write\u00a0».', r.status);
    throw new Souci(`Le changement n’a pas été accepté (erreur ${r.status}). Réessayez dans un moment.`, r.status);
  }
  const tete = async () => (await api('GET', `git/ref/heads/${BRANCHE}`)).object.sha;
  async function lireAlbum(commit) {
    const { content } = await api('GET', `contents/${ALBUM}?ref=${commit}`);
    return new TextDecoder().decode(Uint8Array.from(atob(content.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
  }
  // Chaque photo a un groupe connu, et l'album suit l'ordre des groupes
  const rang = (f) => GROUPES.findIndex((g) => g.id === f.groupe);
  const classer = (fiches) => fiches.map((f) => (rang(f) < 0 ? { ...f, groupe: GROUPES[0].id } : f)).sort((a, b) => rang(a) - rang(b));
  const comprendre = (texte) => classer(JSON.parse(texte.replace(/^\s*window\.ALBUM\s*=\s*/, '').replace(/;?\s*$/, '')));
  const ecrire = (fiches) => (fiches.length ? `window.ALBUM = [\n${fiches.map((f) => `  ${JSON.stringify(f)}`).join(',\n')}\n];\n` : 'window.ALBUM = [];\n');

  /* ---------- Ouvrir la page ---------- */
  const memoire = (quoi) => { try { return quoi(); } catch { return null; } }; // navigation privée : stockage parfois refusé
  const direSouci = (x) => (x instanceof Souci ? x.message : 'La liste des photos est illisible.');
  function oublier() { memoire(() => localStorage.removeItem(RANGEMENT)); memoire(() => sessionStorage.removeItem(RANGEMENT)); cle = ''; }

  function montrerEntree(message = '') {
    pret = false;
    vider();
    enLigne = [];
    suivi = null;
    accueil.hidden = vue.hidden = barre.hidden = pied.hidden = $('essai').hidden = true;
    entree.hidden = false;
    refus.textContent = message;
  }
  function montrerPhotos() {
    pret = true;
    entree.hidden = true;
    pied.hidden = false;
    $('essai').hidden = $('avec-cle').hidden = !essai;
    $('sortir').hidden = essai;
    publier.textContent = essai ? 'Enregistrer' : 'Mettre en ligne';
    aller();
  }

  async function ouvrir() {
    const commit = await tete();
    const texte = await lireAlbum(commit);
    essai = false;
    images = new Map();
    texteEnLigne = texte;
    enLigne = comprendre(texte);
    remettre(commit);
    $('effacer').hidden = true;
    montrerPhotos();
  }
  async function ouvrirEssai() {
    const garde = await window.Essai.lire().catch(() => null);
    const r = await fetch(`../${ALBUM}?${Date.now()}`, { cache: 'no-store' }).catch(() => null);
    if (!r?.ok) throw new Souci('Les photos ne se chargent pas. Vérifiez internet, puis rechargez la page.', 0);
    const vraies = comprendre(await r.text());
    essai = true;
    images = garde?.images ?? new Map();
    enLigne = garde ? classer(window.Essai.completer(garde.fiches, vraies)) : vraies;
    remettre(BRANCHE);
    $('effacer').hidden = !garde;
    montrerPhotos();
  }

  $('connexion').addEventListener('submit', async (e) => {
    e.preventDefault();
    const bouton = e.target.querySelector('[type=submit]');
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
  $('sans-cle').addEventListener('click', () => ouvrirEssai().catch((x) => { refus.textContent = direSouci(x); }));
  $('sortir').addEventListener('click', () => {
    if (changements().length && !confirm('Vos changements ne sont pas en ligne. Se déconnecter quand même ?')) return;
    oublier();
    montrerEntree();
  });
  $('avec-cle').addEventListener('click', async () => {
    const garde = await window.Essai.lire().catch(() => null);
    if ((garde || changements().length) && !confirm('Avec une clé, vous repartez des vraies photos. Votre essai sera effacé. Continuer ?')) return;
    montrerEntree();
  });
  $('effacer').addEventListener('click', async () => {
    if (!confirm('Effacer l’essai et revenir aux vraies photos ?')) return;
    await window.Essai.effacer().catch(() => {});
    suivi = null;
    ouvrirEssai().catch((x) => montrerEntree(direSouci(x)));
  });

  /* ---------- Les photos ---------- */
  function vider() { photos.forEach((p) => p.nouveau && URL.revokeObjectURL(p.vue)); photos = []; liste.replaceChildren(); }
  function remettre(commit) {
    vider();
    photos = enLigne.map((f) => creer({ f: { ...f }, vue: images.has(f.id) ? URL.createObjectURL(images.get(f.id)) : `../${f.fichier}`, secours: `https://raw.githubusercontent.com/${DEPOT}/${commit}/${f.fichier}` }));
  }
  // Une photo tout juste publiée n'est pas encore sur le site : on la prend alors dans le dépôt
  function montrerImage(img, p) {
    img.onerror = p.secours ? () => { img.onerror = null; img.src = p.secours; } : null;
    if (img.getAttribute('src') !== p.vue) img.src = p.vue;
    img.style.objectPosition = p.f.cadrage || '';
  }
  function creer(p) {
    p.el = $('modele').content.firstElementChild.cloneNode(true);
    p.el.querySelector('img').loading = 'lazy';
    montrerImage(p.el.querySelector('img'), p);
    p.el.querySelector('.photo__image').addEventListener('click', () => { if (!p.enlevee) ouvrirFiche(p); });
    p.el.querySelector('[data-modifier]').addEventListener('click', () => ouvrirFiche(p));
    p.el.querySelector('[data-enlever]').addEventListener('click', () => { p.enlevee = !p.enlevee; afficher(); });
    return p;
  }
  const gardees = () => photos.filter((p) => !p.enlevee);
  const duGroupe = (id) => gardees().filter((p) => p.f.groupe === id);
  const nomDe = (p) => p.f.titre || 'Photo sans nom';
  const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

  /* ---------- Écrans 1 et 2 ---------- */
  const tuiles = GROUPES.map((g) => {
    const li = document.createElement('li'), a = Object.assign(document.createElement('a'), { className: 'groupe', href: `#${g.id}` });
    a.innerHTML = '<span class="groupe__image"><img alt=""></span><span><b></b><span></span></span>';
    a.querySelector('b').textContent = g.nom;
    li.append(a);
    $('groupes').append(li);
    return { id: g.id, img: a.querySelector('img'), combien: a.querySelector('span span') };
  });

  // L'adresse dit quel écran montrer : le bouton « retour » du téléphone marche tout seul
  function aller() {
    if (!pret) return;
    ouverte = null;
    if (fenetre.open) fenetre.close();
    groupe = GROUPES.find((g) => g.id === location.hash.slice(1))?.id ?? null;
    accueil.hidden = groupe !== null;
    vue.hidden = groupe === null;
    afficher();
  }
  window.addEventListener('hashchange', () => {
    if (!pret) return;
    aller();
    scrollTo(0, 0);
    (groupe ? vue : accueil).querySelector('h1').focus({ preventScroll: true });
  });

  function afficher() {
    if (groupe === null) {
      tuiles.forEach((t) => {
        const g = duGroupe(t.id);
        t.combien.textContent = g.length ? pluriel(g.length, 'photo', 'photos') : 'Aucune photo';
        t.img.hidden = !g.length;
        if (g.length) montrerImage(t.img, g[0]);
      });
    } else {
      $('titre').textContent = GROUPES.find((g) => g.id === groupe).nom;
      const ici = photos.filter((p) => p.f.groupe === groupe);
      photos.filter((p) => p.f.groupe !== groupe).forEach((p) => p.el.remove());
      ici.forEach((p, i) => {
        if (liste.children[i] !== p.el) liste.insertBefore(p.el, liste.children[i] ?? null);
        const nom = p.el.querySelector('b'), enlever = p.el.querySelector('[data-enlever]');
        nom.textContent = nomDe(p);
        nom.classList.toggle('sans', !p.f.titre);
        p.el.querySelector('.photo__nom span').textContent = p.f.detail ?? '';
        p.el.classList.toggle('photo--enlevee', !!p.enlevee);
        p.el.querySelector('.photo__marque').textContent = p.enlevee ? 'Enlevée' : p.nouveau ? 'Nouvelle' : '';
        enlever.textContent = p.enlevee ? 'Remettre' : 'Enlever';
        enlever.setAttribute('aria-label', `${enlever.textContent} : ${nomDe(p)}`);
        p.el.querySelector('[data-modifier]').setAttribute('aria-label', `Modifier : ${nomDe(p)}`);
      });
      $('vide').hidden = ici.length > 0;
    }
    dire();
  }

  /* ---------- Écran 3 : une photo ---------- */
  $('fiche-groupes').append(...GROUPES.map((g) => {
    const l = document.createElement('label');
    l.append(Object.assign(document.createElement('input'), { type: 'radio', name: 'groupe', value: g.id }), Object.assign(document.createElement('span'), { textContent: g.nom }));
    return l;
  }));
  function ouvrirFiche(p) {
    if (occupe) return;
    ouverte = p;
    $('fiche-titre').textContent = p.nouveau ? 'Nouvelle photo' : 'Modifier la photo';
    montrerImage($('fiche-image'), p);
    fenetre.querySelectorAll('[data-champ]').forEach((c) => { c.value = p.f[c.dataset.champ] ?? ''; });
    fenetre.querySelector(`[name=groupe][value="${p.f.groupe}"]`).checked = true;
    direPlace();
    fenetre.showModal();
    fenetre.scrollTop = 0;
  }
  function direPlace() {
    const g = duGroupe(ouverte.f.groupe), n = g.indexOf(ouverte);
    $('fiche-place').textContent = `Place dans le groupe : ${n + 1} sur ${g.length}`;
    const [premier, avant, apres] = fenetre.querySelectorAll('[data-place]');
    premier.disabled = avant.disabled = n <= 0;
    apres.disabled = n === g.length - 1;
  }
  function deplacer(p, vers) {
    const g = duGroupe(p.f.groupe), cible = g[vers];
    if (!cible || cible === p) return;
    const apres = vers > g.indexOf(p);
    photos.splice(photos.indexOf(p), 1);
    photos.splice(photos.indexOf(cible) + (apres ? 1 : 0), 0, p);
  }
  fenetre.querySelectorAll('[data-champ]').forEach((c) => c.addEventListener('input', () => { ouverte.f[c.dataset.champ] = c.value.replace(/\s+/g, ' ').trim(); }));
  fenetre.querySelectorAll('[data-place]').forEach((b) => b.addEventListener('click', () => {
    const n = duGroupe(ouverte.f.groupe).indexOf(ouverte);
    deplacer(ouverte, { premier: 0, avant: n - 1, apres: n + 1 }[b.dataset.place]);
    direPlace();
    if (b.disabled) fenetre.querySelector('[data-place]:not(:disabled)')?.focus();
  }));
  // Changer de groupe : la photo part à la fin de l'autre groupe
  $('fiche-groupes').addEventListener('change', (e) => {
    ouverte.f.groupe = e.target.value;
    photos.push(...photos.splice(photos.indexOf(ouverte), 1));
    direPlace();
  });
  $('fiche-enlever').addEventListener('click', () => { ouverte.enlevee = true; fermer(); });
  // Un clic à côté de la fenêtre la ferme
  fenetre.addEventListener('pointerdown', (e) => { if (e.target === fenetre) { const r = fenetre.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) fermer(); } });
  fenetre.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); fermer(); });
  fenetre.addEventListener('close', () => fermer()); // touche Échap ou bouton « retour » d'Android
  function fermer() {
    const p = ouverte;
    ouverte = null;
    if (fenetre.open) fenetre.close();
    if (!p || !pret) return;
    // On suit la photo dans son nouveau groupe, pour voir où elle est partie
    if (groupe !== null && p.f.groupe !== groupe) location.hash = p.f.groupe;
    else { afficher(); p.el.scrollIntoView({ block: 'nearest' }); }
  }

  /* ---------- Ce qui a changé ---------- */
  function changements() {
    const mots = [], g = gardees(), avant = new Map(enLigne.map((f) => [f.id, f]));
    const bouge = (p) => !p.nouveau && avant.get(p.f.id).groupe !== p.f.groupe;
    const ajoutees = g.filter((p) => p.nouveau).length;
    const enlevees = photos.filter((p) => p.enlevee && !p.nouveau).length;
    const changees = g.filter((p) => !p.nouveau && (bouge(p) || ['titre', 'detail'].some((c) => (p.f[c] ?? '') !== (avant.get(p.f.id)[c] ?? '')))).length;
    // L'ordre se compare groupe par groupe, sans les photos arrivées ou parties
    const ordre = GROUPES.some(({ id }) => {
      const ici = duGroupe(id), restees = ici.filter((p) => !p.nouveau && !bouge(p)), ids = restees.map((p) => p.f.id);
      return ids.join() !== enLigne.filter((f) => f.groupe === id && ids.includes(f.id)).map((f) => f.id).join()
        || ici.slice(0, restees.length).some((p) => !restees.includes(p));
    });
    if (ajoutees) mots.push(pluriel(ajoutees, 'photo ajoutée', 'photos ajoutées'));
    if (enlevees) mots.push(pluriel(enlevees, 'photo enlevée', 'photos enlevées'));
    if (changees) mots.push(pluriel(changees, 'photo modifiée', 'photos modifiées'));
    if (ordre) mots.push('ordre changé');
    return mots;
  }
  function message(texte, { boutons = false, erreur = false, site = false } = {}) {
    etat.textContent = texte;
    annuler.hidden = publier.hidden = !boutons;
    regarder.hidden = !site;
    barre.classList.toggle('barre--erreur', erreur);
    barre.hidden = !texte;
    document.body.classList.toggle('avec-barre', !!texte);
  }
  function dire() {
    if (occupe) return;
    const mots = changements();
    if (mots.length) { suivi = null; message(`${mots.join(', ')}.`, { boutons: true }); }
    else if (!suivi) message('');
  }
  annuler.addEventListener('click', () => {
    if (!confirm('Annuler tous vos changements ?')) return;
    remettre(BRANCHE);
    afficher();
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
    if (occupe || groupe === null || vue.hidden) return;
    occupe = true;
    const ratees = [], nouvelles = [];
    message('Un instant, les photos se préparent…');
    for (const fichier of fichiers) {
      try {
        const blob = await preparer(fichier);
        const id = `p${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomUUID().slice(0, 8)}`;
        const p = creer({ f: { id, fichier: `photos/${id}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`, titre: '', detail: '', description: '', cadrage: '', groupe }, nouveau: blob, vue: URL.createObjectURL(blob) });
        photos.push(p);
        nouvelles.push(p);
      } catch { ratees.push(fichier.name); }
    }
    occupe = false;
    afficher();
    if (ratees.length) message(`Cette photo ne s’ouvre pas : ${ratees.join(', ')}. Essayez avec une photo JPG.`, { boutons: changements().length > 0, erreur: true });
    else if (nouvelles.length === 1) ouvrirFiche(nouvelles[0]); // une seule photo : on demande tout de suite son nom
    nouvelles[0]?.el.scrollIntoView({ block: 'center' });
  }
  $('fichiers').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) ajouter(f); });
  window.addEventListener('dragover', (e) => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); if (!vue.hidden) document.body.classList.add('depose'); });
  window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('depose'); });
  window.addEventListener('drop', (e) => {
    document.body.classList.remove('depose');
    if (!e.dataTransfer.files.length) return;
    e.preventDefault();
    ajouter([...e.dataTransfer.files]);
  });

  /* ---------- Enregistrer ---------- */
  const base64 = (blob) => new Promise((ok, non) => {
    const l = new FileReader();
    l.onload = () => ok(l.result.slice(l.result.indexOf(',') + 1));
    l.onerror = () => non(new Souci('Une photo n’a pas pu être lue.', 0));
    l.readAsDataURL(blob);
  });

  async function envoyer() {
    const mots = changements(), g = gardees(), fiches = classer(g.map((p) => p.f)), texte = ecrire(fiches);
    const nouvelles = g.filter((p) => p.nouveau);
    const verifier = async () => {
      const commit = await tete();
      const lu = await lireAlbum(commit);
      if (lu === texte) return null; // déjà enregistré : la réponse d'un essai précédent s'était perdue
      if (lu !== texteEnLigne) throw new Souci('Quelqu’un d’autre a changé les photos entre-temps. Rechargez la page, puis refaites vos changements.', 409);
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
    for (let tour = 1; parent && (parent = await verifier()); tour++) {
      const base = (await api('GET', `git/commits/${parent}`)).tree.sha;
      const { sha: tree } = await api('POST', 'git/trees', { base_tree: base, tree: arbre });
      const { sha } = await api('POST', 'git/commits', { message: `Photos : ${mots.join(', ')}`, tree, parents: [parent] });
      try { await api('PATCH', `git/refs/heads/${BRANCHE}`, { sha, force: false }); break; }
      catch (x) { if (x.code !== 422 || tour === 3) throw x; }
    }
    texteEnLigne = texte;
    valider();
  }

  async function enregistrerEssai() {
    const g = gardees(), restent = new Map();
    g.forEach((p) => { const image = p.nouveau ?? images.get(p.f.id); if (image) restent.set(p.f.id, image); });
    try { await window.Essai.ecrire({ fiches: classer(g.map((p) => ({ ...p.f }))), images: restent }); }
    catch { throw new Souci('Ce navigateur refuse de garder l’essai. Quittez la navigation privée, puis réessayez.', 0); }
    images = restent;
    valider();
    $('effacer').hidden = false;
  }

  // Ce qui est à l'écran devient la version de référence
  function valider() {
    const g = gardees();
    enLigne = classer(g.map((p) => ({ ...p.f })));
    photos.filter((p) => p.enlevee).forEach((p) => { p.el.remove(); if (p.nouveau) URL.revokeObjectURL(p.vue); });
    photos = g;
    photos.forEach((p) => { p.nouveau = null; });
  }

  // GitHub met une à deux minutes à republier : on regarde le vrai site jusqu'à y voir la nouvelle liste
  async function suivre(texte) {
    const moi = suivi = {}, fin = Date.now() + 6 * 60e3;
    message('C’est envoyé. Le site sera à jour dans une à deux minutes.');
    while (Date.now() < fin) {
      await new Promise((ok) => setTimeout(ok, 5000));
      if (moi !== suivi) return;
      const vu = await fetch(`../${ALBUM}?${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')).catch(() => '');
      if (moi !== suivi) return;
      if (vu === texte) { message('C’est en ligne.', { site: true }); return; }
    }
    message('C’est envoyé, mais le site met plus de temps que d’habitude. Regardez-le dans quelques minutes.', { site: true });
  }

  publier.addEventListener('click', async () => {
    if (occupe) return;
    occupe = true;
    accueil.inert = vue.inert = pied.inert = true;
    suivi = null;
    message('Un instant…');
    let souci = null;
    try { await (essai ? enregistrerEssai() : envoyer()); }
    catch (x) { souci = x.code === 0 || x.code === 409 ? x.message : `${x instanceof Souci ? x.message : 'La mise en ligne n’a pas marché. Réessayez.'} Rien n’a changé sur le site.`; }
    occupe = false;
    accueil.inert = vue.inert = pied.inert = false;
    afficher();
    if (souci) message(souci, { boutons: true, erreur: true });
    else if (essai) { suivi = {}; message('C’est enregistré.', { site: true }); }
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
