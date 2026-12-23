/**
 * Le carnet de paris. À coller dans un Google Sheet : Extensions > Apps Script.
 *
 * Onglet « Paris »    : une ligne par pari. Supprimer une ligne supprime le pari.
 * Onglet « Réglages » : écrire le vrai prénom en B1 ferme les paris et l'annonce sur le site.
 */
const PERLES = ["coeur", "etoile", "fleur", "ronde", "smiley", "lune", "goutte", "damier"];
const MAX_PARIS = 500;

function doGet() {
  return repondre(avecVerrou(etat));
}

function doPost(e) {
  return repondre(avecVerrou(function () {
    let pari;
    try {
      pari = JSON.parse(e.postData.contents);
    } catch (err) {
      return { erreur: "invalide" };
    }
    return enregistrer(pari);
  }));
}

function enregistrer(pari) {
  const id = String(pari.id || "");
  const qui = propre(pari.qui);
  const prenom = propre(pari.prenom);
  const perle = String(pari.perle || "");

  // Les textes commencent forcément par une lettre : jamais de formule dans la feuille.
  if (!/^[0-9a-f-]{36}$/.test(id)) return { erreur: "invalide" };
  if (!/^\p{L}[\p{L}\p{N} .'’&-]{0,23}$/u.test(qui)) return { erreur: "invalide" };
  if (!/^\p{L}[\p{L} '’-]{0,19}$/u.test(prenom)) return { erreur: "invalide" };
  if (PERLES.indexOf(perle) === -1) return { erreur: "invalide" };
  if (prenomRevele()) return Object.assign({ erreur: "ferme" }, etat());

  const feuille = feuilleParis();
  const lignes = lire(feuille);
  const memeNom = lignes.some(function (l) { return l.id !== id && cle(l.qui) === cle(qui); });
  if (memeNom) return { erreur: "nom_pris" };

  const index = lignes.findIndex(function (l) { return l.id === id; });
  if (index === -1 && lignes.length >= MAX_PARIS) return { erreur: "complet" };

  const ligne = index === -1 ? feuille.getLastRow() + 1 : lignes[index].ligne;
  feuille.getRange(ligne, 1, 1, 5).setNumberFormat("@").setValues([[
    Utilities.formatDate(new Date(), "Europe/Paris", "yyyy-MM-dd HH:mm"), qui, prenom, perle, id,
  ]]);
  SpreadsheetApp.flush();
  return etat();
}

/** Ce que le site a le droit de voir : jamais les identifiants, qui servent à modifier un pari. */
function etat() {
  return {
    revele: prenomRevele(),
    paris: lire(feuilleParis()).map(function (l) {
      return { qui: l.qui, prenom: l.prenom, perle: l.perle };
    }),
  };
}

function lire(feuille) {
  const derniere = feuille.getLastRow();
  if (derniere < 2) return [];
  return feuille.getRange(2, 1, derniere - 1, 5).getDisplayValues()
    .map(function (v, i) {
      return { ligne: i + 2, qui: v[1].trim(), prenom: v[2].trim(), perle: v[3], id: v[4] };
    })
    .filter(function (l) { return l.qui && l.prenom; });
}

function feuilleParis() {
  const classeur = SpreadsheetApp.getActiveSpreadsheet();
  let feuille = classeur.getSheetByName("Paris");
  if (!feuille) {
    feuille = classeur.insertSheet("Paris");
    feuille.appendRow(["Date", "Qui", "Prénom parié", "Perle", "Identifiant"]);
    feuille.setFrozenRows(1);
  }
  return feuille;
}

function prenomRevele() {
  const classeur = SpreadsheetApp.getActiveSpreadsheet();
  let feuille = classeur.getSheetByName("Réglages");
  if (!feuille) {
    feuille = classeur.insertSheet("Réglages");
    feuille.getRange(1, 1).setValue("Prénom révélé (à remplir le jour J)");
    feuille.setColumnWidth(1, 260);
  }
  return propre(feuille.getRange(1, 2).getDisplayValue());
}

function propre(texte) {
  return String(texte || "").normalize("NFC").replace(/\s+/g, " ").trim();
}

function cle(texte) {
  return texte.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
}

function avecVerrou(action) {
  const verrou = LockService.getScriptLock();
  if (!verrou.tryLock(15000)) return { erreur: "occupe" };
  try {
    return action();
  } finally {
    verrou.releaseLock();
  }
}

function repondre(donnees) {
  return ContentService.createTextOutput(JSON.stringify(donnees))
    .setMimeType(ContentService.MimeType.JSON);
}
