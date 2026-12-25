import path from 'node:path';
import { createSocialServer } from './server';

// Electron utility process. The parent supplies only local paths and public OAuth configuration.
const port = (process as unknown as {parentPort: {postMessage: (message: unknown) => void}}).parentPort;
const data = process.argv[2];
const clientId = process.argv[3] ?? '';
if (!port || !data) throw new Error('Inicialização local inválida.');
async function start(){try {
  const server = await createSocialServer({
    authKey: '', production: true, localOnly: true, databasePath: path.join(data, 'social.sqlite'),
    attachmentDir: path.join(data, 'social-attachments'),
    wasmPath: process.argv[4],
    federationKey:process.env.NEBULA_FEDERATION_KEY?Buffer.from(process.env.NEBULA_FEDERATION_KEY,'base64'):undefined,
    discordClientId: clientId, discordRedirectUri: 'http://127.0.0.1:4317/api/auth/discord/callback',
  });
  await server.listen(4317, '127.0.0.1');
  port.postMessage({type:'ready'});
} catch {
  port.postMessage({type:'failed'});
  process.exitCode = 1;
}}
void start();
