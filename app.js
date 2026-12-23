"use strict";

const PERLES = [
  ["coeur", "Cœur"], ["etoile", "Étoile"], ["fleur", "Fleur"], ["ronde", "Perle ronde"],
  ["smiley", "Smiley"], ["lune", "Lune"], ["goutte", "Goutte"], ["damier", "Damier"],
];
const FORMES = PERLES.map(([id]) => id);
const RE_PRENOM = /^\p{L}[\p{L} '’-]{0,19}$/u;
const RE_QUI = /^\p{L}[\p{L}\p{N} .'’&-]{0,23}$/u;

const $ = (id) => document.getElementById(id);
const calme = matchMedia("(prefers-reduced-motion: reduce)");

function svg(balise, attributs = {}) {
  const noeud = document.createElementNS("http://www.w3.org/2000/svg", balise);
  for (const [k, v] of Object.entries(attributs)) noeud.setAttribute(k, v);
  return noeud;
}

function html(balise, texte, classe) {
  const noeud = document.createElement(balise);
  if (texte) noeud.textContent = texte;
  if (classe) noeud.className = classe;
  return noeud;
}

function icone(forme) {
  const noeud = svg("svg", { viewBox: "-50 -50 100 100", "aria-hidden": "true", focusable: "false" });
  noeud.append(svg("use", { href: `#p-${forme}`, x: -50, y: -50, width: 100, height: 100 }));
  return noeud;
}

const propre = (texte) => texte.normalize("NFC").replace(/\s+/g, " ").trim();
const cle = (texte) => texte.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
const joliPrenom = (texte) =>
  propre(texte).toLocaleLowerCase("fr").replace(/(^|[ '’-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase("fr"));
const enumerer = (noms) => new Intl.ListFormat("fr", { type: "conjunction" }).format(noms);

/* ------------------------------------------------------------------ */
/* Le fil : une corde qui vibre, avec des perles qui glissent dessus.  */
/* ------------------------------------------------------------------ */

const NOEUDS = 48;
const PAS = 1 / 120;
const LARGEUR = { cube: 1, disque: 0.5, espace: 0.45, ecart: 0.4, perle: 0.92 };

const actifs = new Set();
let dernier = 0;

function boucle(t) {
  const ecoule = Math.min((t - dernier) / 1000, 0.05);
  dernier = t;
  for (const fil of actifs) {
    if (!fil.hote.isConnected || !fil.avancer(ecoule)) actifs.delete(fil);
    fil.dessiner();
  }
  if (actifs.size) requestAnimationFrame(boucle);
}

class Fil {
  constructor(hote, { taille, fleche }) {
    this.hote = hote;
    this.taille = taille;
    this.fleche = fleche;
    this.u = new Float64Array(NOEUDS);
    this.v = new Float64Array(NOEUDS);
    this.reste = 0;
    this.contenu = [];
    this.perles = [];
    this.sortantes = [];

    this.svg = svg("svg", { "aria-hidden": "true", focusable: "false" });
    this.trait = svg("path", { class: "fil" });
    this.groupe = svg("g");
    this.svg.append(this.trait, this.groupe);
    hote.append(this.svg);

    hote.addEventListener("pointermove", (e) => this.frotter(e));
    hote.addEventListener("pointerleave", () => { this.avant = null; });
    hote.addEventListener("pointerdown", (e) => {
      const { x } = this.position(e);
      this.pincer(x, 7);
    });
    new ResizeObserver(() => this.mesurer()).observe(hote);
    this.mesurer();
  }

  mesurer() {
    const l = this.hote.clientWidth;
    const h = this.hote.clientHeight;
    if (!l || (l === this.l && h === this.h)) return;
    const premiere = !this.l;
    this.l = l;
    this.h = h;
    this.placer(!premiere);
  }

  poser(contenu) {
    if (!contenu.length) return;
    this.contenu = contenu;
    this.placer(false);
  }

  /** Calcule la place de chaque perle ; `net` saute l'animation (redimensionnement). */
  placer(net) {
    if (!this.l || !this.contenu.length) {
      if (this.l) this.poserFil();
      return;
    }
    const marge = margePage();
    const place = this.l - 2 * marge;
    const max = this.taille();
    const nPerles = this.contenu.filter((c) => c.genre === "perle").length;
    const unitesMot = this.contenu.reduce((s, c) => s + (c.genre === "perle" ? 0 : LARGEUR[c.genre]), 0);
    // Le mot garde au moins 60 % de la largeur ; au-delà, les perles des parieurs se chevauchent.
    this.s = Math.min(max, Math.max(place / (unitesMot + nPerles * LARGEUR.perle), (place * 0.6) / unitesMot));
    const reste = place - (unitesMot + LARGEUR.perle) * this.s;
    const pasPerle = Math.min(LARGEUR.perle * this.s, reste / Math.max(nPerles - 1, 1));
    this.poserFil();

    let x = marge;
    let i = 0;
    for (const c of this.contenu) {
      const largeur = LARGEUR[c.genre] * this.s;
      if (c.genre !== "espace" && c.genre !== "ecart") {
        const existante = this.perles[i];
        const p = existante || this.creer(i);
        p.cible = x + largeur / 2;
        this.habiller(p, c);
        i += 1;
      }
      x += c.genre === "perle" ? pasPerle : largeur;
    }
    for (const p of this.perles.splice(i)) {
      p.cible = this.l + 160;
      this.sortantes.push(p);
    }

    if (net || calme.matches) {
      for (const p of this.perles) Object.assign(p, { x: p.cible, vx: 0, s: this.s, arrivee: true });
      for (const p of this.sortantes.splice(0)) p.g.remove();
      this.dessiner();
    }
    this.reveiller();
  }

  /** Le fil nu, au repos. */
  poserFil() {
    this.sag = this.fleche();
    this.y0 = Math.max(this.taille() / 2 + 6, (this.h - this.sag) / 2);
    this.dessiner();
  }

  creer(i) {
    const g = svg("g");
    this.groupe.append(g);
    const attente = this.perles.filter((p) => !p.arrivee).length;
    const p = {
      g, x: this.l + 60 + attente * this.s * 1.25, vx: 0, s: this.s,
      tilt: ((i * 37) % 9) - 4, arrivee: false, signature: "",
    };
    this.perles.push(p);
    return p;
  }

  habiller(p, c) {
    const signature = `${c.genre}:${c.forme || ""}:${c.car || ""}`;
    if (p.signature === signature) return;
    const change = p.signature !== "";
    p.signature = signature;
    const forme = c.genre === "perle" ? c.forme : c.genre;
    p.g.replaceChildren(svg("use", { href: `#p-${forme}`, x: -50, y: -50, width: 100, height: 100 }));
    if (c.car) {
      const texte = svg("text", { x: 0, y: 17 });
      texte.textContent = c.car;
      p.g.append(texte);
    }
    if (change && p.arrivee) this.pincer(p.x, 3);
  }

  hauteur(x) {
    const repos = this.y0 + (4 * this.sag * x * (this.l - x)) / (this.l * this.l);
    const k = Math.min(Math.max((x / this.l) * (NOEUDS - 1), 0), NOEUDS - 1.001);
    const i = Math.floor(k);
    return repos + this.u[i] + (this.u[i + 1] - this.u[i]) * (k - i);
  }

  pincer(x, force) {
    if (calme.matches || !this.l) return;
    const c = (x / this.l) * (NOEUDS - 1);
    for (let i = 1; i < NOEUDS - 1; i++) {
      const v = this.v[i] + force * Math.exp(-((i - c) ** 2) / 8);
      this.v[i] = Math.max(-4, Math.min(4, v * 0.6));
    }
    this.reveiller();
  }

  position(e) {
    const r = this.svg.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  /** Quand le curseur traverse le fil, il le pince au passage. */
  frotter(e) {
    const p = this.position(e);
    const cote = Math.sign(p.y - this.hauteur(p.x));
    if (this.avant && cote !== this.avant.cote) this.pincer(p.x, Math.max(-7, Math.min(7, (p.y - this.avant.y) * 0.5)));
    this.avant = { y: p.y, cote };
  }

  reveiller() {
    if (calme.matches || actifs.has(this)) return;
    if (!actifs.size) {
      dernier = performance.now();
      requestAnimationFrame(boucle);
    }
    actifs.add(this);
  }

  avancer(ecoule) {
    this.reste += ecoule;
    let bouge = true;
    while (this.reste >= PAS) {
      this.reste -= PAS;
      bouge = this.pas();
    }
    return bouge;
  }

  pas() {
    const { u, v } = this;
    let energie = 0;
    for (let i = 1; i < NOEUDS - 1; i++) {
      v[i] = (v[i] + 0.3 * (u[i - 1] - 2 * u[i] + u[i + 1]) - 0.004 * u[i]) * 0.982;
    }
    for (let i = 1; i < NOEUDS - 1; i++) {
      u[i] += v[i];
      energie = Math.max(energie, Math.abs(u[i]), Math.abs(v[i]) * 8);
    }
    let glisse = this.sortantes.length > 0;
    for (const p of [...this.perles, ...this.sortantes]) {
      const d = p.cible - p.x;
      p.vx += (d * 95 - p.vx * 17) * PAS;
      p.x += p.vx * PAS;
      p.s += (this.s - p.s) * 0.08;
      if (!p.arrivee && Math.abs(d) < 4) {
        p.arrivee = true;
        this.pincer(p.x, 2.6);
      }
      if (Math.abs(d) > 0.1 || Math.abs(p.vx) > 1 || Math.abs(this.s - p.s) > 0.05) glisse = true;
    }
    this.sortantes = this.sortantes.filter((p) => {
      if (p.x < this.l + 100) return true;
      p.g.remove();
      return false;
    });
    return glisse || energie > 0.08;
  }

  dessiner() {
    if (!this.l) return;
    const dx = this.l / (NOEUDS - 1);
    let d = `M0 ${this.hauteur(0).toFixed(1)}`;
    for (let i = 1; i < NOEUDS; i++) d += `L${(i * dx).toFixed(1)} ${this.hauteur(i * dx).toFixed(1)}`;
    this.trait.setAttribute("d", d);
    for (const p of [...this.perles, ...this.sortantes]) {
      const y = this.hauteur(p.x);
      const pente = Math.atan2(this.hauteur(p.x + 8) - this.hauteur(p.x - 8), 16) * (180 / Math.PI);
      p.g.setAttribute("transform",
        `translate(${p.x.toFixed(1)} ${y.toFixed(1)}) rotate(${(pente + p.tilt).toFixed(1)}) scale(${(p.s / 100).toFixed(4)})`);
    }
  }
}

const margePage = () => parseFloat(getComputedStyle(document.querySelector(".corps")).paddingLeft);

function enPerles(prenom) {
  return [...prenom.normalize("NFC").toLocaleUpperCase("fr")].map((car) => {
    if (car === " ") return { genre: "espace" };
    if (/\p{L}|\?/u.test(car)) return { genre: "cube", car };
    return { genre: "disque" };
  });
}

/* ------------------------------------------------------------------ */
/* Où vont les paris : Google Sheet, appareil (essai) ou exemple.      */
/* ------------------------------------------------------------------ */

const parametres = new URLSearchParams(location.search);
const exemple = parametres.get("exemple");
const surCetOrdinateur = ["localhost", "127.0.0.1"].includes(location.hostname);
// Publié sans feuille Google, le site n'accepte aucun pari : ils seraient perdus.
const mode = exemple !== null ? "exemple"
  : window.PARI?.api ? "ligne"
  : surCetOrdinateur ? "essai" : "attente";

const EXEMPLE = [
  ["Mamie Jo", "Jeanne", "coeur"], ["Karim", "Alma", "etoile"], ["Tonton Luc", "Jeanne", "smiley"],
  ["Inès", "Victoire", "fleur"], ["Paul", "Jeanne", "damier"], ["Awa", "Alma", "ronde"],
  ["Papi Michel", "Marie-Lou", "goutte"], ["Sofia", "Lou", "lune"], ["Hugo", "Alma", "goutte"],
  ["Tata Léa", "Jeanne", "ronde"], ["Yann", "Éléonore", "etoile"], ["Chloé B.", "Lou", "coeur"],
].map(([qui, prenom, perle]) => ({ qui, prenom, perle }));

class Refus extends Error {
  constructor(code, donnees) {
    super(code);
    this.code = code;
    this.donnees = donnees;
  }
}

function memoire(nom, initial) {
  return {
    lire() {
      try { return JSON.parse(localStorage.getItem(nom)) ?? initial; } catch { return initial; }
    },
    ecrire(valeur) {
      try { localStorage.setItem(nom, JSON.stringify(valeur)); } catch { /* navigation privée */ }
    },
  };
}

const carnets = {
  ligne: {
    async appeler(corps) {
      // Un corps texte évite la requête préalable CORS, qu'Apps Script ne sait pas traiter.
      const options = corps ? { method: "POST", body: JSON.stringify(corps) } : {};
      const reponse = await fetch(window.PARI.api, { ...options, signal: AbortSignal.timeout(25000) });
      const donnees = await reponse.json();
      if (donnees.erreur) throw new Refus(donnees.erreur, donnees);
      return donnees;
    },
    charger() { return this.appeler(); },
    enregistrer(pari) { return this.appeler(pari); },
  },
  essai: {
    reserve: memoire("pari-prenom:essai", []),
    async charger() { return { revele: "", paris: this.reserve.lire() }; },
    async enregistrer(pari) {
      const paris = this.reserve.lire();
      if (paris.some((p) => p.id !== pari.id && cle(p.qui) === cle(pari.qui))) throw new Refus("nom_pris");
      const i = paris.findIndex((p) => p.id === pari.id);
      if (i === -1) paris.push(pari); else paris[i] = pari;
      this.reserve.ecrire(paris);
      return this.charger();
    },
  },
  exemple: {
    paris: [...EXEMPLE],
    async charger() { return { revele: exemple === "revele" ? "Alma" : "", paris: this.paris }; },
    async enregistrer(pari) {
      if (this.paris.some((p) => p.id !== pari.id && cle(p.qui) === cle(pari.qui))) throw new Refus("nom_pris");
      this.paris = [...this.paris.filter((p) => p.id !== pari.id), pari];
      return this.charger();
    },
  },
};
const carnet = carnets[mode];
const miens = mode === "exemple"
  ? { liste: [], lire() { return this.liste; }, ecrire(l) { this.liste = l; } }
  : memoire(`pari-prenom:miens:${mode}`, []);

/* ------------------------------------------------------------------ */
/* La page                                                             */
/* ------------------------------------------------------------------ */

const etat = { charge: false, revele: "", paris: [], enCours: null, saisie: false };
const formulaire = $("formulaire");
const filHero = new Fil($("fil-hero"), {
  taille: () => Math.min(116, Math.max(58, innerWidth * 0.09)),
  fleche: () => Math.min(70, innerWidth * 0.055),
});
const filsMur = new Map();

function perleChoisie() {
  return formulaire.elements.perle.value;
}

function choisirPerle(forme) {
  formulaire.elements.perle.value = forme;
}

const auHasard = () => FORMES[Math.floor(Math.random() * FORMES.length)];

function peindreHero() {
  if (etat.revele) {
    filHero.poser([...enPerles(etat.revele), { genre: "ecart" }, { genre: "perle", forme: "coeur" }]);
    return;
  }
  const saisi = etat.saisie ? propre($("prenom").value) : miens.lire().at(-1)?.prenom;
  const forme = etat.saisie ? perleChoisie() : miens.lire().at(-1)?.perle;
  filHero.poser([...enPerles(saisi || "?????"), { genre: "ecart" }, { genre: "perle", forme }]);
}

function peindreBoutonParier() {
  const prenom = joliPrenom($("prenom").value);
  $("parier").textContent = prenom ? `Parier sur ${prenom}` : "Parier";
}

function peindreTable() {
  const mes = miens.lire();
  etat.saisie = !etat.revele && (etat.saisie || mes.length === 0);
  formulaire.hidden = !etat.saisie;
  $("annuler").hidden = mes.length === 0;
  $("mes-paris").hidden = etat.saisie || Boolean(etat.revele);
  $("annonce").hidden = !etat.revele;

  $("titre").textContent = etat.revele ? "Elle s’appelle" : "Elle s’appellera";
  if (etat.revele) {
    document.title = `Elle s’appelle ${etat.revele}`;
    const gagnants = etat.paris.filter((p) => cle(p.prenom) === cle(etat.revele)).map((p) => p.qui);
    $("annonce").replaceChildren(
      html("span", `Bienvenue ${etat.revele}\u00a0!`),
      html("span", gagnants.length ? `Bien vu ${enumerer(gagnants)}.` : "Personne n’avait trouvé."),
    );
  }

  $("mes-paris-liste").replaceChildren(...mes.map((pari) => {
    const ligne = html("li");
    const changer = html("button", "Changer", "lien");
    changer.type = "button";
    changer.setAttribute("aria-label", `Changer le pari de ${pari.qui}`);
    changer.addEventListener("click", () => ouvrir(pari));
    ligne.append(html("span", `${pari.qui}, c’est noté\u00a0: tu paries sur ${pari.prenom}.`), changer);
    return ligne;
  }));
  peindreHero();
}

function ouvrir(pari) {
  etat.enCours = pari || null;
  etat.saisie = true;
  $("prenom").value = pari?.prenom || "";
  $("qui").value = pari?.qui || "";
  choisirPerle(pari?.perle || auHasard());
  effacerErreurs();
  peindreBoutonParier();
  peindreTable();
  $("prenom").focus();
}

function regrouper(paris) {
  const groupes = new Map();
  for (const pari of paris) {
    const k = cle(pari.prenom);
    if (!groupes.has(k)) groupes.set(k, { k, prenom: pari.prenom, parieurs: [] });
    groupes.get(k).parieurs.push(pari);
  }
  const gagnant = cle(etat.revele);
  return [...groupes.values()].sort((a, b) =>
    (b.k === gagnant) - (a.k === gagnant)
    || b.parieurs.length - a.parieurs.length
    || a.prenom.localeCompare(b.prenom, "fr"));
}

const compter = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

const guetteur = new IntersectionObserver((entrees) => {
  for (const { isIntersecting, target } of entrees) {
    if (!isIntersecting) continue;
    guetteur.unobserve(target);
    target.entrer();
  }
}, { threshold: 0.2 });

function creerRang(groupe) {
  const rang = html("li", "", "rang");
  const titre = html("h3", "", "invisible");
  const hote = html("div", "", "fil-hote");
  const noms = html("ul", "", "parieurs");
  rang.append(titre, hote, noms);
  const fil = new Fil(hote, {
    taille: () => Math.min(58, Math.max(36, innerWidth * 0.05)),
    fleche: () => Math.min(34, innerWidth * 0.03),
  });
  let visible = false;
  let contenu = [];
  hote.entrer = () => { visible = true; fil.poser(contenu); };
  guetteur.observe(hote);

  return {
    rang,
    peindre({ prenom, parieurs }) {
      titre.textContent = `${prenom}, ${compter(parieurs.length, "pari")}`;
      noms.replaceChildren(...parieurs.map((p) => {
        const li = html("li");
        li.append(icone(FORMES.includes(p.perle) ? p.perle : "ronde"), html("span", p.qui));
        return li;
      }));
      contenu = [
        ...enPerles(prenom), { genre: "ecart" },
        ...parieurs.map((p) => ({ genre: "perle", forme: FORMES.includes(p.perle) ? p.perle : "ronde" })),
      ];
      if (visible) fil.poser(contenu);
    },
  };
}

function peindreMur() {
  const groupes = regrouper(etat.paris);
  const vus = new Set();
  groupes.forEach((groupe) => {
    vus.add(groupe.k);
    if (!filsMur.has(groupe.k)) filsMur.set(groupe.k, creerRang(groupe));
    filsMur.get(groupe.k).peindre(groupe);
  });
  for (const [k, { rang }] of filsMur) {
    if (vus.has(k)) continue;
    rang.remove();
    filsMur.delete(k);
  }
  groupes.forEach(({ k }, i) => {
    const { rang } = filsMur.get(k);
    if ($("rangs").children[i] !== rang) $("rangs").insertBefore(rang, $("rangs").children[i] || null);
  });

  $("bilan").textContent = etat.paris.length
    ? `${compter(etat.paris.length, "pari")}, ${compter(groupes.length, "prénom")}`
    : "";
  $("etat-mur").replaceChildren(...(etat.paris.length || !etat.charge
    ? []
    : [html("p", "Aucun pari pour l’instant. À toi d’enfiler la première perle.", "vide")]));
}

function recevoir({ revele, paris }) {
  Object.assign(etat, { charge: true, revele: revele || "", paris });
  if (etat.revele) etat.saisie = false;
  // Un pari supprimé dans la feuille ne doit pas rester affiché chez son auteur.
  const connus = new Set(paris.map((p) => cle(p.qui)));
  miens.ecrire(miens.lire().filter((p) => connus.has(cle(p.qui))));
  peindreTable();
  peindreMur();
}

async function charger() {
  if (!etat.charge) $("etat-mur").replaceChildren(html("p", "On déroule les fils…", "vide"));
  try {
    recevoir(await carnet.charger());
  } catch {
    if (etat.charge) return;
    const encore = html("button", "Réessayer", "bouton");
    encore.type = "button";
    encore.addEventListener("click", charger);
    $("etat-mur").replaceChildren(html("p", "Les paris ne se chargent pas. Vérifie ta connexion.", "vide"), encore);
  }
}

/* ------------------------------------------------------------------ */
/* Le formulaire                                                       */
/* ------------------------------------------------------------------ */

function signaler(champ, message) {
  $(`err-${champ}`).textContent = message;
  if (champ !== "envoi") $(champ).setAttribute("aria-invalid", message ? "true" : "false");
}

function effacerErreurs() {
  for (const champ of ["prenom", "qui", "envoi"]) signaler(champ, "");
}

const MESSAGES = {
  occupe: "Beaucoup de monde en même temps. Réessaie dans quelques secondes.",
  complet: "Le carnet est plein, il n’accepte plus de nouveau pari.",
  invalide: "Ce pari n’est pas passé. Vérifie les deux prénoms et réessaie.",
};

function verifier(prenom, qui) {
  effacerErreurs();
  if (!RE_PRENOM.test(prenom)) {
    signaler("prenom", prenom ? "Des lettres seulement, 20 au maximum." : "Écris le prénom sur lequel tu paries.");
  }
  if (!RE_QUI.test(qui)) {
    signaler("qui", qui ? "Commence par une lettre, sans symbole." : "Écris ton prénom, pour savoir qui a gagné.");
  }
  const fautif = formulaire.querySelector('[aria-invalid="true"]');
  fautif?.focus();
  return !fautif;
}

formulaire.addEventListener("submit", async (e) => {
  e.preventDefault();
  const bouton = $("parier");
  if (bouton.getAttribute("aria-disabled") === "true") return;

  const prenom = joliPrenom($("prenom").value);
  const qui = propre($("qui").value);
  if (!verifier(prenom, qui)) return;

  const pari = { id: etat.enCours?.id || crypto.randomUUID(), qui, prenom, perle: perleChoisie() };
  etat.enCours = etat.enCours || { id: pari.id };
  bouton.setAttribute("aria-disabled", "true");
  bouton.textContent = "On enfile ta perle…";
  try {
    const donnees = await carnet.enregistrer(pari);
    miens.ecrire([...miens.lire().filter((p) => p.id !== pari.id), pari]);
    Object.assign(etat, { enCours: null, saisie: false });
    recevoir(donnees);
    $("mes-paris").focus({ preventScroll: true });
  } catch (erreur) {
    if (erreur.code === "ferme") recevoir(erreur.donnees);
    else if (erreur.code === "nom_pris") {
      signaler("qui", `Il y a déjà un pari au nom de ${qui}. Ajoute une initiale, par exemple «\u00a0${qui.split(" ")[0]}\u00a0B.\u00a0».`);
      $("qui").focus();
    } else signaler("envoi", MESSAGES[erreur.code] || "Ton pari n’est pas parti. Vérifie ta connexion et réessaie.");
  } finally {
    bouton.removeAttribute("aria-disabled");
    peindreBoutonParier();
  }
});

$("prenom").addEventListener("input", () => {
  signaler("prenom", "");
  peindreBoutonParier();
  peindreHero();
});
$("qui").addEventListener("input", () => signaler("qui", ""));
$("autre").addEventListener("click", () => ouvrir(null));
$("annuler").addEventListener("click", () => {
  Object.assign(etat, { enCours: null, saisie: false });
  peindreTable();
});

$("perles").append(...PERLES.map(([id, nom]) => {
  const choix = html("label");
  const radio = html("input");
  Object.assign(radio, { type: "radio", name: "perle", value: id });
  radio.setAttribute("aria-label", nom);
  choix.title = nom;
  choix.append(radio, icone(id));
  return choix;
}));
$("perles").addEventListener("change", peindreHero);
choisirPerle(auHasard());

const AVIS = {
  essai: "Mode essai : les paris restent sur cet appareil.",
  exemple: "Exemple avec de faux paris.",
};
if (AVIS[mode]) {
  $("essai").textContent = AVIS[mode];
  $("essai").hidden = false;
}

if (mode === "attente") {
  etat.saisie = true;
  peindreHero();
  formulaire.hidden = true;
  document.querySelector(".mur").hidden = true;
  $("annonce").textContent = "On attend une fille. Les paris sur son prénom ouvrent bientôt.";
  $("annonce").hidden = false;
} else {
  peindreTable();
  charger();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && etat.charge && mode === "ligne") charger();
});
