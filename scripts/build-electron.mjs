import { build } from 'esbuild';
import { existsSync, readFileSync } from 'node:fs';

const raw = process.env.NLAUNCHER_PUBLIC_API_URL ?? '';
let api = '';
if (raw) {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('NLAUNCHER_PUBLIC_API_URL deve ser uma origem HTTPS sem credenciais.');
  }
  api = url.origin;
}
const common = { bundle: true, platform: 'node', format: 'cjs', external: ['electron', 'sql.js'], logLevel: 'info' };
const envFile = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
const localDiscordId = process.env.NLAUNCHER_DISCORD_CLIENT_ID ?? /^NLAUNCHER_DISCORD_CLIENT_ID\s*=\s*["']?(\d+)/m.exec(envFile)?.[1] ?? '';
if(localDiscordId && !/^\d{5,25}$/.test(localDiscordId))throw new Error('Client ID Discord inválido.');
await build({ ...common, entryPoints: ['apps/desktop/src/main/main.ts'], outfile: 'apps/desktop/dist/main/main.cjs', define: { __NEBULA_API_URL__: JSON.stringify(api), __NEBULA_LOCAL_DISCORD_ID__: JSON.stringify(localDiscordId) } });
await build({ ...common, entryPoints: ['apps/desktop/src/preload/preload.ts'], outfile: 'apps/desktop/dist/preload/preload.cjs' });
await build({ ...common, packages:'external', entryPoints:['apps/api/src/local-service.ts'],outfile:'apps/desktop/dist/services/local-service.cjs' });
