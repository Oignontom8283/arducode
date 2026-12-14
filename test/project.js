// Teste src/project.ts (analyse et édition de sketch.yaml) : node test/project.js
const assert = require('assert'), path = require('path'), esbuild = require('esbuild');
const out = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'src', 'project.ts')], bundle: true, platform: 'node', format: 'cjs', write: false });
const m = { exports: {} };
new Function('module', 'exports', 'require', out.outputFiles[0].text)(m, m.exports, require);
const { parseProject, setKey } = m.exports;
let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { e.message = name + ' : ' + e.message; throw e; } };

t('valeurs valides, clés natives et section', () => {
  const r = parseProject('default_fqbn: arduino:avr:uno\ndefault_programmer: usbasp\narducode:\n  baud_rate: 115200\n  library_paths: [./lib, ../common]\n  verbose: true\n');
  assert.deepStrictEqual(r.values, { board: 'arduino:avr:uno', programmer: 'usbasp', baudRate: 115200, libraryPaths: ['./lib', '../common'], verbose: true });
  assert.strictEqual(r.problems.length, 0);
});
t('les clés d\'arduino-cli sont ignorées sans bruit', () => {
  const r = parseProject('default_port: /dev/ttyUSB0\ndefault_protocol: serial\nprofiles:\n  uno:\n    fqbn: arduino:avr:uno\ndefault_profile: uno\nautre: 1\n');
  assert.deepStrictEqual(r.values, {});
  assert.strictEqual(r.problems.length, 0);
});
t('fichier vide ou sans section', () => {
  assert.deepStrictEqual(parseProject('').values, {});
  assert.deepStrictEqual(parseProject('# rien\n').problems, []);
  assert.deepStrictEqual(parseProject('arducode:\n').problems, []);
});
t('syntaxe invalide : ligne indiquée, fichier ignoré', () => {
  const r = parseProject('default_fqbn: arduino:avr:uno\narducode:\n\tbad: tab\n');
  assert.ok(r.invalid && r.problems[0].line === 2 && r.problems[0].message, JSON.stringify(r));
});
t('clé inconnue de la section avec suggestion', () => {
  const r = parseProject('arducode:\n  baud_rat: 9600\n');
  assert.ok(/Did you mean "baud_rate"/.test(r.problems[0].message) && r.problems[0].line === 1, JSON.stringify(r));
});
t('mauvais type et valeur interdite', () => {
  const r = parseProject('default_fqbn: [1, 2]\narducode:\n  baud_rate: "9600"\n  warnings: tout\n  library_paths: ./lib\n');
  assert.strictEqual(r.problems.length, 4, JSON.stringify(r));
  assert.deepStrictEqual(r.values, {});
});
t('section qui n\'est pas une table', () => {
  const r = parseProject('arducode: oops\n');
  assert.strictEqual(r.problems.length, 1);
});
t('écriture : clé native remplacée, commentaires et clés d\'autres outils conservés', () => {
  const src = '# mon projet\ndefault_fqbn: arduino:avr:uno\ndefault_port: /dev/ttyUSB0 # port\nprofiles:\n  p:\n    fqbn: x\n';
  assert.strictEqual(setKey(src, 'board', 'arduino:avr:mega'), '# mon projet\ndefault_fqbn: arduino:avr:mega\ndefault_port: /dev/ttyUSB0 # port\nprofiles:\n  p:\n    fqbn: x\n');
});
t('écriture : crée la section arducode', () => {
  assert.strictEqual(setKey('default_fqbn: a:b:c\n', 'baudRate', 9600), 'default_fqbn: a:b:c\narducode:\n  baud_rate: 9600\n');
  assert.strictEqual(setKey('', 'board', 'x:y:z'), 'default_fqbn: x:y:z\n');
});
t('écriture : liste en ligne, chaînes ambiguës protégées', () => {
  const o = setKey('', 'libraryPaths', ['./lib', '../x']);
  assert.strictEqual(o, 'arducode:\n  library_paths: [ ./lib, ../x ]\n');
  assert.deepStrictEqual(parseProject(setKey('', 'exportDir', 'true')).values, { exportDir: 'true' });
  assert.deepStrictEqual(parseProject(setKey('', 'buildProperties', ['build.extra_flags=-DX=1', 'a: b'])).values, { buildProperties: ['build.extra_flags=-DX=1', 'a: b'] });
});
t('écriture : fichier invalide refusé plutôt qu\'écrasé', () => {
  assert.throws(() => setKey('arducode:\n\tx: 1\n', 'verbose', true), /sketch\.yaml/);
});
t('écriture : fins de ligne Windows conservées', () => {
  assert.strictEqual(setKey('default_fqbn: a:b:c\r\n', 'board', 'd:e:f'), 'default_fqbn: d:e:f\r\n');
});
t('aller-retour : tout ce qu\'on écrit se relit', () => {
  let s = '';
  const all = { board: 'arduino:avr:uno', programmer: 'usbasp', libraryPaths: ['./lib'], useGlobalLibraries: false, warnings: 'more', buildProperties: ['a=1'], verifyAfterUpload: true, verbose: false, baudRate: 115200, monitorConfig: ['parity=none'], additionalBoardUrls: ['https://x/y.json'], exportDir: './out' };
  for (const [k, v] of Object.entries(all)) { s = setKey(s, k, v); }
  const r = parseProject(s);
  assert.deepStrictEqual(r.values, all); assert.strictEqual(r.problems.length, 0);
});
console.log(n + ' tests : ok');
