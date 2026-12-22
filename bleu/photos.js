/* Les photos du groupe de la page, sans celles que la page montre déjà : les trois premières, puis toutes sur demande.
   <section class="photos" data-groupe="fetes" data-deja="depart03 depart18">. Sans autre photo, la section reste cachée. */
(async () => {
  const section = document.querySelector('.photos'), grille = section.querySelector('.grille'), plus = section.querySelector('.plus');
  const { groupe, deja } = section.dataset, montrees = deja.split(' ');
  const photos = (await chargerAlbum()).filter((f) => f.groupe === groupe && !montrees.includes(f.id));
  const carte = (f) => {
    const li = document.createElement('li'), image = new Image(), nom = document.createElement('h3'), detail = document.createElement('p');
    li.className = 'carte';
    image.className = 'photo';
    image.loading = 'lazy';
    image.alt = f.description || f.titre || '';
    if (f.cadrage) image.style.objectPosition = f.cadrage;
    image.src = adressePhoto(f);
    nom.textContent = f.titre ?? '';
    detail.textContent = f.detail ?? '';
    li.append(image, nom, detail);
    return li;
  };
  section.hidden = !photos.length;
  grille.replaceChildren(...photos.slice(0, 3).map(carte));
  plus.hidden = photos.length <= 3;
  plus.addEventListener('click', () => {
    const suite = photos.slice(3).map(carte);
    grille.append(...suite);
    plus.hidden = true;
    suite[0].tabIndex = -1;
    suite[0].focus({ preventScroll: true });
  });
})();
