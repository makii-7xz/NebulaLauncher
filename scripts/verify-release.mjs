import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.env.NEBULA_RELEASE_DIR || 'release');
const manifest = readFileSync(path.join(root, 'latest.yml'), 'utf8');
const version = /^version:\s*(.+)$/m.exec(manifest)?.[1]?.trim();
const file = /^path:\s*(.+)$/m.exec(manifest)?.[1]?.trim().replace(/^['"]|['"]$/g, '');
const expected = /^sha512:\s*(\S+)$/m.exec(manifest)?.[1];
const packageVersion = JSON.parse(readFileSync('package.json', 'utf8')).version;
if (version !== packageVersion || !file || path.basename(file) !== file || !file.endsWith('.exe') || !expected) throw new Error('Manifesto de atualização inválido.');
const installer = path.join(root, file);
const actual = createHash('sha512').update(readFileSync(installer)).digest('base64');
if (actual !== expected || !existsSync(installer + '.blockmap')) throw new Error('Integridade do instalador ou blockmap inválida.');
console.log(`Instalador ${version} e manifesto verificados.`);
