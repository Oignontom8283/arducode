// Teste src/lexicon.ts avec de vraies sorties d'arduino-cli (messages en anglais, LC_ALL=C) : node test/lexicon.js
const assert = require('assert'), path = require('path'), esbuild = require('esbuild');
const out = esbuild.buildSync({ entryPoints: [path.join(__dirname, '..', 'src', 'lexicon.ts')], bundle: true, platform: 'node', format: 'cjs', write: false });
const m = { exports: {} };
new Function('module', 'exports', 'require', out.outputFiles[0].text)(m, m.exports, require);
const tr = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[i] ?? `{${i}}`);
const { diagnose, catalog } = m.exports;
const first = (text) => diagnose(text, tr)[0];
const cases = [
  ['missing-header', '/p/nohdr.ino:1:10: fatal error: Nope.h: No such file or directory\n #include <Nope.h>\ncompilation terminated.\nError during build: exit status 1', 'Nope.h'],
  ['undeclared', "/p/a.ino: In function 'void setup()':\n/p/a.ino:1:15: error: 'foo' was not declared in this scope\n", 'foo'],
  ['expected-token', "/p/a.ino:1:25: error: expected ',' or ';' before '}' token\n"],
  ['expected-token', "/p/a.ino:9:1: error: expected '}' at end of input\n"],
  ['no-type', "/p/a.ino:1:1: error: 'Servo' does not name a type; did you mean 'Serial'?\n", 'Servo'],
  ['stray-character', "/p/a.ino:1:56: error: stray '\\342' in program\n"],
  ['wrong-arguments', "/p/a.ino:1:24: error: too few arguments to function 'void pinMode(uint8_t, uint8_t)'\n"],
  ['redefinition', "/p/a.ino:1:17: error: redefinition of 'void a()'\n"],
  ['missing-setup-loop', "main.cpp:43: undefined reference to `setup'\ncollect2: error: ld returned 1 exit status\n", 'setup'],
  ['undefined-reference', "/p/a.ino:1: undefined reference to `f()'\ncollect2: error: ld returned 1 exit status\n", 'f()'],
  ['multiple-definition', "x.o: multiple definition of `counter'\n", 'counter'],
  ['ram-full', 'Error during build: data section exceeds available space in board\n'],
  ['flash-full', 'Error during build: text section exceeds available space in board\n'],
  ['no-board', 'Missing FQBN (Fully Qualified Board Name)\n'],
  ['board-unknown', "Error during build: Platform 'esp32:esp32' not found: platform not installed\nTry running `arduino-cli core install esp32:esp32`\n"],
  ['board-unknown', 'Error during build: Invalid FQBN: board arduino:avr:nope not found\n'],
  ['no-upload-port', 'Error during Upload: Failed uploading: no upload port provided\n'],
  ['port-missing', 'OS error: cannot open port /dev/ttyUSB9: No such file or directory\nError: unable to open port /dev/ttyUSB9 for programmer arduino\nError during Upload: Failed uploading: uploading error: exit status 1\n'],
  ['port-missing', 'avrdude: ser_open(): can\'t open device "\\\\.\\COM9": The system cannot find the file specified.\n'],
  ['port-busy', 'avrdude: ser_open(): can\'t open device "\\\\.\\COM3": Access is denied.\n'],
  ['port-permission', 'avrdude: ser_open(): can\'t open device "/dev/ttyUSB0": Permission denied\n'],
  ['no-sync', 'avrdude: stk500_recv(): programmer is not responding\navrdude: stk500_getsync() attempt 10 of 10: not in sync: resp=0x00\n'],
  ['esp-connect', 'A fatal error occurred: Failed to connect to ESP32: Wrong boot mode detected (0x13)!\n'],
  ['bad-project-file', "Can't open sketch: error loading sketch project file: yaml: line 3: found character that cannot start any token\n"],
  ['bad-sketch', "Can't open sketch: main file missing from sketch: /p/wrong/wrong.ino\n"],
  ['bad-library', 'Invalid library found in /p/lib/Bad: no header files found\n'],
  ['clock', 'Error: signature expired\n'],
  ['network', 'Get "https://downloads.arduino.cc/packages/package_index.json": dial tcp: lookup downloads.arduino.cc: no such host\n'],
];
for (const [id, text, arg] of cases) {
  const d = first(text);
  assert.ok(d, 'rien reconnu : ' + id + ' ← ' + text.slice(0, 60));
  assert.strictEqual(d.id, id, `${id} attendu, ${d.id} obtenu pour : ${text.slice(0, 70)}`);
  if (arg) { assert.strictEqual(d.arg, arg); assert.ok(d.title.includes(arg) || d.id === 'missing-header' || d.id === 'undefined-reference' || d.id === 'multiple-definition' || d.id === 'missing-setup-loop' || d.title.includes(arg), d.title); }
  assert.ok(d.causes.length && d.fixes.length && d.evidence);
}
assert.deepStrictEqual(diagnose('Sketch uses 444 bytes (1%) of program storage space.\n', tr), [], 'un succès ne doit rien signaler');
assert.ok(!/\{\d\}/.test(first("/p/a.ino:1:15: error: 'foo' was not declared in this scope\n").title));
const all = catalog(tr);
assert.ok(all.length >= 25 && all.every(e => e.title && !/\{\d\}/.test(e.title) && e.causes.length && e.fixes.length));
assert.strictEqual(new Set(all.map(e => e.id)).size, all.length);
console.log(cases.length + ' sorties reconnues, ' + all.length + ' entrées : ok');
