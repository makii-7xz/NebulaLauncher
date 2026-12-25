import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,copyFileSync,mkdirSync} from 'node:fs';
import {parseEnv} from 'node:util';
import path from 'node:path';

const origin=process.argv[2];
if(!origin||!/^https:\/\/[a-z0-9-]+\.wispbyte\.app$/.test(origin))throw Error('Informe a origem HTTPS Wispbyte.');
const env=parseEnv(readFileSync('.env','utf8'));
const clientId=process.env.NLAUNCHER_DISCORD_CLIENT_ID??env.NLAUNCHER_DISCORD_CLIENT_ID;
if(!clientId||!/^\d{5,25}$/.test(clientId))throw Error('Client ID Discord público ausente.');
execFileSync(process.execPath,['scripts/build-hosted-pilot.mjs'],{stdio:'inherit'});
const out=path.resolve('release/wispbyte-pilot');mkdirSync(out,{recursive:true});
for(const name of ['server.cjs','sql-wasm.wasm'])copyFileSync(path.resolve('release/alwaysdata-pilot',name),path.join(out,name));
writeFileSync(path.join(out,'index.js'),`// Configuração pública do piloto. Nenhuma credencial neste arquivo.\nprocess.env.NEBULA_PUBLIC_ORIGIN=${JSON.stringify(origin)};\nprocess.env.NLAUNCHER_DISCORD_CLIENT_ID=${JSON.stringify(clientId)};\nprocess.env.NEBULA_DATA_DIR='/home/container/nebula-data';\nprocess.env.PORT=process.env.SERVER_PORT||process.env.PORT;\nprocess.env.HOST='0.0.0.0';\ndelete process.env.IP;\nrequire('./server.cjs');\n`);
console.log('Arquivos do piloto preparados em release/wispbyte-pilot.');
