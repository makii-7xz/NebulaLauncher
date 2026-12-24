import { constants, copyFileSync, cpSync, existsSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';

const [source, destination] = process.argv.slice(2);
if (!source || !destination) throw new Error('Informe o diretório de origem e o diretório de destino.');
const from = path.resolve(source), to = path.resolve(destination);
const database = path.join(from, 'social.sqlite'), target = path.join(to, 'social.sqlite');
if (from === to || !statSync(database).isFile() || existsSync(target)) throw new Error('Origem inválida ou banco de destino já existente.');
mkdirSync(to, { recursive: true });
const attachments = path.join(from, 'attachments'), output = path.join(to, 'social-attachments');
if (existsSync(attachments)) {
  if (existsSync(output)) throw new Error('A pasta de anexos de destino já existe.');
  cpSync(attachments, output, { recursive: true, errorOnExist: true, force: false });
}
copyFileSync(database, target, constants.COPYFILE_EXCL);
console.log('Banco social e anexos copiados. A origem foi preservada.');
