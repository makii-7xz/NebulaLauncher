import {build} from 'esbuild';
import {mkdirSync,copyFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import path from 'node:path';

const require=createRequire(import.meta.url);
const output=path.resolve('release/alwaysdata-pilot');
mkdirSync(output,{recursive:true});
await build({entryPoints:['apps/api/src/hosted-pilot.ts'],outfile:path.join(output,'server.cjs'),
  bundle:true,platform:'node',target:'node22',format:'cjs',external:['mediasoup'],logLevel:'info'});
copyFileSync(require.resolve('sql.js/dist/sql-wasm.wasm'),path.join(output,'sql-wasm.wasm'));
console.log('Piloto preparado em release/alwaysdata-pilot.');
