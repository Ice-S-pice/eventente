/* L'album de l'accueil, dont on tourne les pages : tous les groupes, un bouton chacun. */
(() => {
  let TOUTES = [], PHOTOS = [], groupes = [], groupe = ''; // PHOTOS : celles du groupe ouvert
  const album = document.querySelector('.album');
  const livre = album.querySelector('.livre');
  const gauche = album.querySelector('.page--gauche');
  const droite = album.querySelector('.page--droite');
  const feuille = album.querySelector('.feuille');
  const [recto, verso] = feuille.children;
  const petit = matchMedia('(max-width: 47.99rem)');
  const calme = matchMedia('(prefers-reduced-motion: reduce)');
  const photosDe = (id) => TOUTES.filter((f) => f.groupe === id);
  const voisin = (s) => groupes[(groupes.findIndex((g) => g.id === groupe) + s + groupes.length) % groupes.length].id;
  const net = (texte) => String(texte ?? '').replace(/[&<>"]/g, (s) => `&#${s.charCodeAt(0)};`);
  // Après la dernière photo d'un nombre impair, la page de droite reste blanche
  const contenu = (f) => {
    if (!f) return '';
    return `<img src="${adressePhoto(f)}" alt="${net(f.description || f.titre)}"${f.cadrage ? ` style="object-position: ${net(f.cadrage)}"` : ''}><figcaption><b>${net(f.titre)}</b> ${net(f.detail)}</figcaption>`;
  };
  const garde = new Map(); // photos déjà chargées, pour qu'aucune page ne tourne à vide
  const charger = (f) => {
    if (!f) return null;
    if (!garde.has(f)) { const i = new Image(); i.src = adressePhoto(f); garde.set(f, i.decode().catch(() => {})); }
    return garde.get(f);
  };
  let p = 0, demande = 0, animation = null;

  // Après la dernière photo d'un groupe vient la première du groupe suivant, et l'inverse
  async function aller(n, vers = groupe, sens = n > p ? 1 : -1) {
    const simple = petit.matches;
    if (n >= photosDe(vers).length) { vers = voisin(1); n = 0; }
    if (n < 0) { vers = voisin(-1); n = photosDe(vers).length - 1; }
    if (!simple) n -= n % 2;
    if (n === p && vers === groupe) return;
    const moi = ++demande;
    p = n;
    if (vers !== groupe) { groupe = vers; PHOTOS = photosDe(vers); marquer(); }
    const une = PHOTOS[n], deux = PHOTOS[n + 1];
    await Promise.all([charger(une), !simple && charger(deux)]);
    if (moi !== demande) return;
    animation?.finish();
    album.querySelector('.lu').textContent = PHOTOS.slice(n, n + (simple ? 1 : 2)).map((f) => f.titre).filter(Boolean).join(', ');
    if (simple || calme.matches) {
      gauche.innerHTML = contenu(une);
      droite.innerHTML = contenu(deux);
    } else {
      const ancienneGauche = gauche.innerHTML, ancienneDroite = droite.innerHTML;
      recto.innerHTML = sens > 0 ? ancienneDroite : contenu(deux);
      verso.innerHTML = sens > 0 ? contenu(une) : ancienneGauche;
      feuille.hidden = false;
      const angles = [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-180deg)' }];
      animation = feuille.animate(sens > 0 ? angles : angles.reverse(), { duration: 620, easing: 'cubic-bezier(0.45, 0.1, 0.25, 1)', fill: 'forwards' });
      if (sens > 0) droite.innerHTML = contenu(deux); else gauche.innerHTML = contenu(une);
      const celle = animation;
      const poser = () => { gauche.innerHTML = contenu(une); droite.innerHTML = contenu(deux); feuille.hidden = true; celle.cancel(); if (animation === celle) animation = null; };
      animation = { finish: () => { celle.onfinish = null; poser(); } };
      celle.onfinish = poser;
    }
    [2, 3, -1, -2, 1].forEach((d) => charger(PHOTOS[n + d]));
    if (n + 2 >= PHOTOS.length) photosDe(voisin(1)).slice(0, 2).forEach(charger);
  }
  const pas = (s) => aller(petit.matches ? p + s : p - (p % 2) + 2 * s, groupe, s);
  // Un bouton par groupe qui a des photos
  const choix = album.querySelector('.groupes');
  const marquer = () => [...choix.children].forEach((b, i) => b.setAttribute('aria-pressed', groupes[i].id === groupe));
  const ordre = (id) => groupes.findIndex((g) => g.id === id);
  album.querySelectorAll('[data-pas]').forEach((b) => b.addEventListener('click', () => pas(Number(b.dataset.pas))));
  let glisse = false;
  livre.addEventListener('click', (e) => {
    if (glisse) { glisse = false; return; }
    const r = livre.getBoundingClientRect();
    pas(e.clientX < r.left + r.width / (petit.matches ? 3 : 2) ? -1 : 1);
  });
  // Au doigt : glisser pour tourner
  let x0 = 0, y0 = 0;
  livre.addEventListener('touchstart', (e) => { glisse = false; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  livre.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) { glisse = true; pas(dx < 0 ? 1 : -1); setTimeout(() => { glisse = false; }, 350); }
  });
  // Passage téléphone ↔ ordinateur : reposer les deux pages
  function poserPages() {
    animation?.finish();
    if (!petit.matches) p -= p % 2;
    gauche.innerHTML = contenu(PHOTOS[p]);
    droite.innerHTML = contenu(PHOTOS[p + 1]);
    album.querySelector('.fleches').hidden = groupes.length < 2 && PHOTOS.length <= (petit.matches ? 1 : 2);
  }
  petit.addEventListener('change', poserPages);

  function demarrer(liste) {
    const noms = window.GROUPES ?? [{ id: '', nom: '' }];
    TOUTES = liste;
    // Sans photo, pas d'album vide
    album.hidden = !TOUTES.length;
    document.querySelectorAll('a[href="#photos"]').forEach((a) => { a.hidden = !TOUTES.length; });
    if (!TOUTES.length) return;
    groupes = noms.filter((g) => photosDe(g.id).length);
    groupe = groupes[0].id;
    PHOTOS = photosDe(groupe);
    if (groupes.length > 1) choix.replaceChildren(...groupes.map((g) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: g.nom });
      b.addEventListener('click', () => aller(0, g.id, g.id === groupe ? undefined : Math.sign(ordre(g.id) - ordre(groupe))));
      return b;
    }));
    marquer();
    poserPages();
    new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); PHOTOS.slice(2, 4).forEach(charger); } }, { rootMargin: '400px' }).observe(livre);
  }
  chargerAlbum().then(demarrer);
})();
