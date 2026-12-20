export function socialTransportError(base: string, error: unknown): Error {
  if (!(error instanceof TypeError)) return error instanceof Error ? error : new Error('Falha na comunicação social.');
  let host = 'servidor social';
  try { host = new URL(base).host; } catch { /* Endereço inválido será tratado pela própria configuração. */ }
  if (/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host)) {
    return new Error(`O serviço social local (${host}) não está em execução. Em desenvolvimento, inicie o NLauncher com npm run dev. A versão instalada precisa de uma API social hospedada e configurada.`);
  }
  return new Error(`Não foi possível conectar ao serviço social em ${host}. Verifique a API e a conexão com a internet, depois tente novamente.`);
}
