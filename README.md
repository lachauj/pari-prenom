# Elle s'appellera…

Un site où la famille et les amis parient sur le prénom. Chaque prénom est un fil, chaque parieur une perle.

## Brancher le carnet de paris (une seule fois)

1. Créer un Google Sheet vide sur https://sheets.new, avec un compte Google personnel.
2. Menu **Extensions > Apps Script**. Effacer le contenu, coller celui de `google-script.gs`, enregistrer.
3. **Déployer > Nouveau déploiement**, type **Application Web**.
   - Exécuter en tant que : **Moi**
   - Qui a accès : **Tout le monde**
4. Autoriser l'accès, puis copier l'adresse qui finit par `/exec`.
5. La coller dans `config.js`, à la ligne `api`.

Après une modification du script : **Déployer > Gérer les déploiements > Modifier > Nouvelle version**, pour garder la même adresse.

## Au quotidien, dans le Google Sheet

- Supprimer un pari : supprimer sa ligne dans l'onglet « Paris ».
- Le jour J : écrire le prénom en B1 de l'onglet « Réglages ». Les paris se ferment et le site annonce les gagnants.

## Voir le site avec de faux paris

- `?exemple` : la page avec des paris inventés
- `?exemple=revele` : la page du jour J
