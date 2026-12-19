// Recettes de base partagées avec la famille.
window.grimoireBoulangerie = [
  {
    id:'base-pain-campagne', name:'Pain de campagne', category:'Boulangerie',
    servings:6, minutes:245, prepMinutes:25, cookMinutes:40, restMinutes:180,
    description:'Un pain à la croûte bien dorée, pour une grosse miche.',
    ingredients:[['farine de blé T65',400,'g'],['farine de seigle',100,'g'],['eau',350,'ml'],['levure boulangère fraîche',10,'g'],['sel',10,'g']],
    steps:'Délayer la levure dans une partie de l’eau tiède. Mélanger avec les farines et le reste de l’eau. Ajouter le sel et pétrir 10 min.\nCouvrir et laisser lever environ 2 h, jusqu’à ce que la pâte double de volume.\nRabattre, bouler et laisser lever 1 h sur une feuille de papier cuisson.\nPréchauffer le four à 240 °C avec un plat métallique en bas. Grigner le pain, enfourner et verser prudemment un peu d’eau chaude dans le plat pour créer de la vapeur.\nCuire 15 min à 240 °C puis 25 min à 210 °C. Laisser refroidir sur une grille.',
    utensils:'Saladier, balance, four, grille'
  },
  {
    id:'base-pain-complet', name:'Pain complet', category:'Boulangerie',
    servings:6, minutes:230, prepMinutes:20, cookMinutes:40, restMinutes:170,
    ingredients:[['farine complète T150',400,'g'],['farine T65',100,'g'],['eau',370,'ml'],['levure boulangère fraîche',12,'g'],['sel',10,'g']],
    steps:'Délayer la levure dans l’eau tiède, puis mélanger avec les farines et le sel. Pétrir 10 min.\nCouvrir et laisser lever environ 2 h.\nFaçonner la miche, laisser lever 50 min et préchauffer le four à 220 °C.\nGrigner et cuire environ 40 min avec un peu de vapeur au début. Laisser refroidir sur une grille.',
    utensils:'Saladier, balance, four, grille'
  },
  {
    id:'base-pate-pizza', name:'Pâte à pizza maison', category:'Boulangerie',
    servings:4, minutes:135, prepMinutes:15, cookMinutes:0, restMinutes:120,
    description:'Deux pâtons pour deux pizzas fines de 28 à 30 cm.',
    ingredients:[['farine T00 ou T65',300,'g'],['eau',190,'ml'],['levure boulangère fraîche',5,'g'],['sel',6,'g'],['huile d’olive',10,'ml']],
    steps:'Délayer la levure dans l’eau à température ambiante. Ajouter la farine, puis le sel et l’huile.\nPétrir 8 à 10 min jusqu’à obtenir une pâte souple.\nCouvrir et laisser lever environ 2 h, jusqu’à ce que la pâte double de volume.\nDiviser en deux pâtons. Étaler sur un plan fariné, garnir et cuire sur une plaque bien chaude à 250 °C environ 8 à 12 min selon le four.',
    utensils:'Saladier, balance, rouleau, four'
  },
  {
    id:'base-pizza-margherita', name:'Pizza Margherita', category:'Plats',
    servings:2, minutes:35, prepMinutes:15, cookMinutes:10, restMinutes:10,
    ingredients:[['pâte à pizza prête à étaler',250,'g'],['tomates concassées',100,'g'],['mozzarella égouttée',125,'g'],['huile d’olive',10,'ml'],['basilic frais','','']],
    steps:'Préchauffer le four à 250 °C avec une plaque. Étaler le pâton.\nRépartir la tomate, la mozzarella et l’huile.\nCuire 8 à 12 min sur la plaque chaude jusqu’à ce que les bords soient dorés. Ajouter le basilic au service.'
  },
  {
    id:'base-pate-fraiche', name:'Pâte fraîche aux œufs', category:'Boulangerie',
    servings:4, minutes:50, prepMinutes:20, cookMinutes:4, restMinutes:30,
    description:'La base des raviolis, tagliatelles et lasagnes maison.',
    ingredients:[['farine T00 ou T55',200,'g'],['œufs',2,'pièces'],['sel',2,'g']],
    steps:'Mélanger la farine, les œufs et le sel. Pétrir environ 10 min pour obtenir une boule lisse. Ajouter quelques gouttes d’eau si elle reste trop sèche.\nEmballer et laisser reposer 30 min au réfrigérateur.\nÉtaler très finement au rouleau ou au laminoir, puis découper selon la forme souhaitée.\nCuire les pâtes dans une grande casserole d’eau bouillante salée, généralement 2 à 4 min selon l’épaisseur.',
    utensils:'Saladier, rouleau ou laminoir, casserole'
  },
  {
    id:'base-tagliatelles', name:'Tagliatelles fraîches maison', category:'Plats',
    servings:4, minutes:55, prepMinutes:20, cookMinutes:5, restMinutes:30,
    ingredients:[['farine T00 ou T55',200,'g'],['œufs',2,'pièces'],['sel',2,'g'],['huile d’olive',10,'ml'],['parmesan',40,'g']],
    steps:'Pétrir la farine, les œufs et le sel pendant 10 min. Emballer et laisser reposer 30 min au frais.\nÉtaler finement et couper en bandes de 6 à 8 mm. Fariner légèrement pour les séparer.\nCuire 2 à 4 min dans l’eau bouillante salée. Égoutter, ajouter l’huile et servir avec le parmesan.'
  },
  {
    id:'base-spaghettis-tomate', name:'Spaghettis à la tomate', category:'Plats',
    servings:4, minutes:30, prepMinutes:10, cookMinutes:20,
    ingredients:[['spaghettis',400,'g'],['tomates concassées',500,'g'],['oignon',1,'pièce'],['ail',2,'gousses'],['huile d’olive',20,'ml'],['basilic','',''],['sel et poivre','','']],
    steps:'Faire revenir l’oignon émincé dans l’huile pendant 5 min. Ajouter l’ail haché et les tomates.\nLaisser mijoter 15 min, saler et poivrer.\nCuire les spaghettis selon le paquet, égoutter et mélanger avec la sauce. Ajouter le basilic.'
  }
].map(recipe=>({
  ...recipe, author:'', media:[], favorite:false, updated:1700000000000,
  ingredients:recipe.ingredients.map(([name,quantity,unit])=>({name,quantity:String(quantity),unit}))
}));
