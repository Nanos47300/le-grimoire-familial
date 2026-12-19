const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const context={window:{}};
vm.runInNewContext(read('boulangerie.js'),context);
const recipes=context.window.grimoireBoulangerie;
assert.equal(new Set(recipes.map(r=>r.id)).size,recipes.length);
for(const r of recipes){
  assert.ok(r.name&&r.steps&&r.ingredients.length&&r.servings>0);
  assert.ok(r.ingredients.every(i=>typeof i.quantity==='string'&&i.name));
}
const html=read('index.html');
const mappings=JSON.parse(html.match(/const dishPhotos=(\[.*?\]);/)[1]);
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/œ/g,'oe').replace(/[’'’-]/g,' ').replace(/\s+/g,' ');
for(const r of recipes)assert.ok(mappings.some(([label])=>normalize(r.name).startsWith(label)),r.name);
const sw=read('sw.js');
for(const [,file] of mappings){
  const image=fs.readFileSync(path.join(root,'photos',file+'.webp'));
  assert.equal(image.toString('ascii',0,4),'RIFF');
  assert.equal(image.toString('ascii',8,12),'WEBP');
  assert.ok(sw.includes('./photos/'+file+'.webp'));
}
for(const script of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(script[1]);
console.log('Recettes, images WebP, cache hors ligne et scripts vérifiés.');
