/* Ce que toutes les pages partagent : le menu du téléphone, la tente en 3D (chargée à la demande) et la demande de prix. */

const RACINE = new URL('.', document.currentScript.src).href; // le dossier « bleu/ »
const PAGES = [
  ['manifestations/', 'Manifestations'],
  ['mariages-et-fetes/', 'Mariages et fêtes'],
  ['chantiers/', 'Chantiers'],
  ['complements/', 'Compléments'],
  ['achat/', 'Achat'],
];
const ici = (chemin) => location.href.split(/[?#]/)[0].replace(/index\.html$/, '') === RACINE + chemin;
const liens = (liste) => liste.map(([chemin, nom]) => `<a href="${RACINE}${chemin}"${ici(chemin) ? ' aria-current="page"' : ''}>${nom}</a>`);

/* ---------- La tente en 3D : le fichier est lourd, il ne vient que si on en a besoin ---------- */
let tente3D = null;
window.charger3D = () => (tente3D ??= new Promise((oui, non) => {
  const s = document.createElement('script');
  s.src = `${RACINE}tente3d.js?v=1`;
  s.onload = () => oui((toile) => tourneSeule(toile, window.Tente3D(toile)));
  s.onerror = non;
  document.head.append(s);
}));

// La tente tourne toute seule, lentement, tant qu'elle est à l'écran. Le doigt ou la souris peut la tenir ; relâchée, elle repart.
const TOUR = 40; // secondes pour un tour complet
function tourneSeule(toile, trois) {
  const sansMouvement = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = false, tenue = false, image = 0, avant = 0, elan = 0;
  const pas = (t) => {
    const duree = Math.min(0.25, Math.max(0, (t - avant) / 1000));
    avant = t;
    elan = Math.min(1, elan + duree / 1.5); // départ en douceur
    trois.tourner(elan * duree * 2 * Math.PI / TOUR);
    image = requestAnimationFrame(pas);
  };
  const accorder = () => {
    cancelAnimationFrame(image);
    if (!visible || tenue || sansMouvement.matches) return;
    avant = performance.now();
    image = requestAnimationFrame(pas);
  };
  new IntersectionObserver((e) => { visible = e.at(-1).isIntersecting; accorder(); }).observe(toile);
  sansMouvement.addEventListener('change', accorder);
  toile.addEventListener('pointerdown', () => { tenue = true; accorder(); });
  toile.addEventListener('pointerup', () => { tenue = false; elan = 0; accorder(); });
  toile.addEventListener('pointercancel', () => { tenue = false; accorder(); }); // le doigt faisait défiler la page
  return trois;
}

/* ---------- Les photos : la liste est tenue par la page « gestion », dans photos/album.js ---------- */
window.chargerAlbum = () => new Promise((oui) => {
  const rendre = () => {
    const noms = window.GROUPES ?? [{ id: '', nom: '' }];
    oui((window.ALBUM ?? []).map((f) => (noms.some((g) => g.id === f.groupe) ? f : { ...f, groupe: noms[0].id })));
  };
  if (window.ALBUM) { rendre(); return; }
  const liste = document.createElement('script');
  liste.src = `${RACINE}../photos/album.js?${Date.now()}`; // toujours la liste du moment
  // Photos d'essai de la page « gestion » : seulement dans le navigateur qui les a faites
  const essai = async () => { if (localStorage.getItem('eventente-essai')) { await import(`${RACINE}../gestion/essai.js?v=3`); await window.Essai.montrer(); } };
  liste.onload = liste.onerror = () => essai().catch(() => {}).then(rendre);
  document.head.append(liste);
});
window.adressePhoto = (f) => (f.fichier.startsWith('blob:') ? f.fichier : `${RACINE}../${f.fichier}`);

/* ---------- Le menu du téléphone ---------- */
(() => {
  const bouton = document.querySelector('.tete__menu');
  const menu = document.createElement('dialog');
  menu.className = 'menu';
  menu.setAttribute('aria-label', 'Menu');
  menu.innerHTML = `
    <div class="menu__tete"><button type="button">Fermer</button></div>
    <ul>${liens([['', 'Accueil'], ...PAGES]).map((a) => `<li>${a}</li>`).join('')}</ul>
    <div class="menu__bas"><a href="${RACINE}#tailles">Tailles</a><a href="${RACINE}#photos">Photos</a><a href="#contact">Demander un prix</a><a href="tel:+41795035284">079 503 52 84</a></div>`;
  document.body.append(menu);
  bouton.addEventListener('click', () => menu.showModal());
  menu.addEventListener('click', (e) => { if (e.target.closest('button, a')) menu.close(); });
})();

/* ---------- La demande de prix : le même formulaire en bas de chaque page ---------- */
// <footer class="contact" id="contact" data-pour="Chantier"> : « C'est pour » est déjà coché
(() => {
  const pied = document.querySelector('.contact'), pour = pied.dataset.pour ?? '';
  pied.innerHTML = `
  <div class="col contact__in duo">
    <div class="duo__titre">
      <h2>${pour === 'Achat' ? 'Dites-nous ce qu’il vous faut.' : 'Dites-nous la date.'}</h2>
      <a class="contact__tel" href="tel:+41795035284">079 503 52 84</a>
      <div class="contact__infos">
        <p><a href="mailto:info@eventente.ch">info@eventente.ch</a></p>
        <p>${pour === 'Achat' ? `<a href="${RACINE}">Nous louons aussi des tentes.</a>` : `<a href="${RACINE}achat/">Nous vendons aussi des tentes neuves.</a>`}</p>
      </div>
    </div>
      <form class="duo__visuel">
        <fieldset>
          <legend>C’est pour</legend>
          <div class="choix"><label><input type="radio" name="projet" value="Manifestation"><span>Manifestation</span></label><label><input type="radio" name="projet" value="Mariage ou fête"><span>Mariage ou fête</span></label><label><input type="radio" name="projet" value="Chantier"><span>Chantier</span></label><label><input type="radio" name="projet" value="Achat"><span>Achat</span></label></div>
        </fieldset>
        <label class="champ moitie"><span>Nom</span><input name="nom" autocomplete="name" maxlength="120" required></label>
        <label class="champ moitie"><span>Téléphone</span><input name="telephone" type="tel" autocomplete="tel" maxlength="40" required></label>
        <label class="champ moitie"><span>E-mail</span><input name="email" type="email" autocomplete="email" maxlength="160" required></label>
        <fieldset class="moitie--large" data-location>
          <legend>Date et lieu</legend>
          <div class="date-lieu">
            <label><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v14H4zM4 10.5h16M8.5 3v5M15.5 3v5"/></svg><input name="date" type="date" class="vide" aria-label="Date"></label>
            <label><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21c-4.5-4.6-6.75-8.1-6.75-11a6.75 6.75 0 0 1 13.5 0c0 2.9-2.25 6.4-6.75 11z"/><circle cx="12" cy="10" r="2.25"/></svg><input name="lieu" autocomplete="address-level2" maxlength="160" placeholder="Adresse ou ville" aria-label="Lieu"></label>
          </div>
        </fieldset>
        <details class="precisions" data-location>
          <summary>Préciser le lieu et les besoins<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg></summary>
          <div class="precisions__in">
        <fieldset data-location>
          <legend>Type de sol</legend>
          <div class="choix choix--sol">
            <label><input type="radio" name="sol" value="Herbe"><span>Herbe</span></label>
            <label><input type="radio" name="sol" value="Tout-venant"><span>Tout-venant</span></label>
            <label><input type="radio" name="sol" value="Goudron"><span>Goudron</span></label>
            <label><input type="radio" name="sol" value="Béton"><span>Béton</span></label>
          </div>
        </fieldset>
        <fieldset class="questions" data-location>
          <div class="question" role="radiogroup" aria-labelledby="q-planter">
            <p id="q-planter">Possibilité de planter des piquets</p>
            <div class="choix"><label><input type="radio" name="planter" value="Oui"><span>Oui</span></label><label><input type="radio" name="planter" value="Non"><span>Non</span></label></div>
          </div>
          <div class="question" role="radiogroup" aria-labelledby="q-camionnette">
            <p id="q-camionnette">Accès direct en camionnette</p>
            <div class="choix"><label><input type="radio" name="camionnette" value="Oui"><span>Oui</span></label><label><input type="radio" name="camionnette" value="Non"><span>Non</span></label></div>
          </div>
          <div class="question" role="radiogroup" aria-labelledby="q-eclairage">
            <p id="q-eclairage">Besoin d’éclairage</p>
            <div class="choix"><label><input type="radio" name="eclairage" value="Oui"><span>Oui</span></label><label><input type="radio" name="eclairage" value="Non"><span>Non</span></label></div>
          </div>
          <div class="question" role="radiogroup" aria-labelledby="q-chauffage">
            <p id="q-chauffage">Besoin de chauffage</p>
            <div class="choix"><label><input type="radio" name="chauffage" value="Oui"><span>Oui</span></label><label><input type="radio" name="chauffage" value="Non"><span>Non</span></label></div>
          </div>
          <div class="question" role="radiogroup" aria-labelledby="q-mobilier">
            <p id="q-mobilier">Besoin de mobilier</p>
            <div class="choix"><label><input type="radio" name="mobilier" value="Oui"><span>Oui</span></label><label><input type="radio" name="mobilier" value="Non"><span>Non</span></label></div>
          </div>
        </fieldset>
        <fieldset data-meubles hidden disabled>
          <legend>Quel mobilier</legend>
          <div class="choix"><label><input type="checkbox" name="meubles" value="Tables"><span>Tables</span></label><label><input type="checkbox" name="meubles" value="Chaises"><span>Chaises</span></label><label><input type="checkbox" name="meubles" value="Bancs"><span>Bancs</span></label></div>
        </fieldset>
          </div>
        </details>
        <label class="champ"><span>Remarque</span><textarea name="message" rows="3" maxlength="4000"></textarea></label>
        <label class="piege" aria-hidden="true">Ne pas remplir<input name="site_web" tabindex="-1" autocomplete="off"></label>
        <div class="envoi">
          <button class="bouton" type="submit">Envoyer</button>
          <p role="status"></p>
        </div>
      </form>
  </div>
  <div class="pied"><div class="col"><p>Eventente Michot, Crissier</p><nav class="pied__liens" aria-label="Pages">${liens(PAGES).join('')}</nav></div></div>`;
  pied.querySelectorAll('[name=projet]').forEach((r) => { r.defaultChecked = r.value === pour; });
})();

/* ---------- Des boutons « Demander un prix » vers le formulaire ---------- */
window.Demande = (() => {
  const form = document.querySelector('.contact form'), message = form.elements.message;
  // Une tente à acheter : ni date, ni sol, ni montage à préciser
  const accorder = () => {
    const achat = form.elements.projet.value === 'Achat';
    form.querySelectorAll('[data-location]').forEach((f) => { f.hidden = f.disabled = achat; });
    const meubles = form.querySelector('[data-meubles]');
    meubles.hidden = meubles.disabled = achat || form.elements.mobilier.value !== 'Oui';
  };
  form.addEventListener('change', accorder);
  form.addEventListener('reset', () => setTimeout(accorder));
  accorder();
  let pose = '';
  return {
    // La remarque écrite par un bouton ; ce que le visiteur a tapé lui-même n'est jamais remplacé
    proposer(texte) {
      if (message.value && message.value !== pose) return;
      message.value = pose = texte;
    },
    // Le chauffage et les meubles choisis sur la page Compléments
    cocher(choix) {
      const meubles = choix.filter((c) => c !== 'Chauffage');
      form.querySelectorAll('[name=chauffage]').forEach((r) => { r.checked = r.value === 'Oui' && choix.includes('Chauffage'); });
      form.querySelectorAll('[name=mobilier]').forEach((r) => { r.checked = r.value === 'Oui' && meubles.length > 0; });
      form.querySelectorAll('[name=meubles]').forEach((r) => { r.checked = meubles.includes(r.value); });
      accorder();
      if (choix.length) form.querySelector('.precisions').open = true; // on voit ce qui a été coché
    },
  };
})();

/* ---------- Formulaire : la demande part par e-mail à info@eventente.ch, par le service Web3Forms ---------- */
(() => {
  // La clé reçue de web3forms.com. Elle est faite pour être visible dans la page : elle ne permet que d'écrire à info@eventente.ch.
  // Sans clé, la messagerie du visiteur s'ouvre avec la demande déjà écrite.
  const CLE = '';
  const form = document.querySelector('.contact form'), bouton = form.querySelector('[type=submit]'), etat = form.querySelector('[role=status]');
  function lire(d) {
    const v = (n) => (d.get(n) ?? '').trim();
    const date = v('date').split('-').reverse().join('.');
    return {
      sujet: ['Demande de prix', v('projet'), date].filter(Boolean).join(', '),
      champs: [['C’est pour', v('projet')], ['Nom', v('nom')], ['Téléphone', v('telephone')], ['E-mail', v('email')], ['Date', date], ['Lieu', v('lieu')], ['Type de sol', v('sol')], ['Planter des piquets', v('planter')], ['Accès en camionnette', v('camionnette')], ['Besoin d’éclairage', v('eclairage')], ['Besoin de chauffage', v('chauffage')], ['Besoin de mobilier', v('mobilier')], ['Mobilier', d.getAll('meubles').join(', ')], ['Remarque', v('message')]].filter(([, x]) => x),
    };
  }
  function messagerie({ sujet, champs }) {
    const texte = `Bonjour,\r\n\r\n${champs.map(([n, x]) => `${n} : ${x}`).join('\r\n')}`;
    location.href = `mailto:info@eventente.ch?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(texte)}`;
  }
  async function envoyer({ sujet, champs }) {
    // « email » (et non « E-mail ») : Répondre écrit alors directement au client
    const corps = { access_key: CLE, subject: sujet, from_name: 'Site Eventente', ...Object.fromEntries(champs.map(([n, x]) => [n === 'E-mail' ? 'email' : n, x])) };
    const r = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(corps),
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok || !(await r.json()).success) throw new Error();
  }
  // La date : pas avant aujourd'hui, et en gris tant qu'elle n'est pas choisie
  const quand = form.elements.date, griser = () => quand.classList.toggle('vide', !quand.value);
  quand.min = new Date().toLocaleDateString('sv'); // AAAA-MM-JJ
  quand.addEventListener('input', griser);
  quand.addEventListener('click', () => { try { quand.showPicker(); } catch { /* vieux navigateur : la date se tape au clavier */ } });
  form.addEventListener('reset', () => setTimeout(griser));
  griser();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = new FormData(form), demande = lire(d);
    if (!CLE) {
      messagerie(demande);
      etat.textContent = 'Votre messagerie s’ouvre, il reste à envoyer l’e-mail. Sinon, appelez-nous au 079 503 52 84.';
      return;
    }
    bouton.disabled = true;
    etat.textContent = 'Envoi…';
    try {
      if (d.get('site_web')) throw new Error(); // case cachée remplie : c'est un robot
      await envoyer(demande);
      form.reset();
      etat.textContent = 'Merci, votre demande est envoyée.';
    } catch {
      etat.textContent = 'L’envoi n’a pas marché. Appelez-nous au 079 503 52 84.';
    }
    bouton.disabled = false;
  });
})();
