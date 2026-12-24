import type { KnowledgeEntry } from './nebula-ai';

export const knowledge: KnowledgeEntry[] = [
  ['home','Início','home','O início reúne jogos recentes, favoritos e acesso rápido à biblioteca.'],
  ['library','Biblioteca','library','Abra Biblioteca e use Adicionar jogo para selecionar um executável. Buscar jogos instalados procura instalações detectáveis. Abra um jogo para editar argumentos, capa e detalhes.'],
  ['profile','Perfil e personalização','profile','Clique no cartão de usuário e em Editar perfil. Personalize avatar, banner, fundo, widgets e privacidade.'],
  ['friends','Amigos','friends','Em Amigos, use Encontrar para buscar por username ou ID e enviar uma solicitação. A área social requer uma sessão e um servidor acessível.'],
  ['messages','Mensagens','messages','Abra uma conversa em Mensagens para enviar texto e anexos. O histórico depende do serviço social.'],
  ['communities','Comunidades e cargos','communities','Em Comunidades você pode criar um servidor e administrar canais, cargos, convites e permissões conforme sua autoridade.'],
  ['voice','Chamadas e tela','messages','Os controles de chamada ficam na área de conversas e canais de voz. O compartilhamento exige selecionar uma fonte e autorizar a captura.'],
  ['monitor','Nebula Monitor e overlay','monitor','O Monitor do PC mostra métricas disponíveis neste dispositivo. O overlay pode ser aberto pelo atalho configurado em suas preferências de desempenho.'],
  ['capture','Capturas e gravações','monitor','A biblioteca de capturas permite organizar imagens e vídeos. Inicie gravações explicitamente e escolha as fontes e permissões.'],
  ['spaces','Nebula Spaces','spaces','Em Nebula Spaces, crie ou descubra espaços, consulte salas e organize atividades e eventos. A privacidade determina quem pode acessar.'],
  ['progress','Progressão e recompensas','achievements','Em Progressão consulte níveis, XP, conquistas, missões, rankings, temporadas e itens. Recompensas dependem de regras verificadas pelo servidor.'],
  ['platforms','Steam e Epic','achievements','As contas conectadas e integrações disponíveis ficam em Progressão. A descoberta local de jogos depende dos dados disponíveis no computador. Não forneça senhas da plataforma.'],
  ['settings','Configurações e solução de problemas','settings','Em Configurações ajuste aparência, notificações e áudio. Se a área social falhar, verifique a conexão e se o servidor social configurado está disponível.'],
  ['ai','NebulaIA e Nubi','ai','O Nubi oferece consulta à documentação local. A geração de respostas por IA permanece desconectada até a configuração de um provedor futuro.'],
].map(([id,title,section,text])=>({id,title,section,text}));

export function searchKnowledge(query:string, section:string):KnowledgeEntry[] {
  const normalize=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const words=normalize(query).match(/[a-z0-9]{3,}/g)??[];
  return knowledge.map(entry=>{
    const title=normalize(entry.title+' '+entry.id), body=normalize(entry.text);
    const score=words.reduce((n,w)=>n+(title.includes(w)?3:body.includes(w)?1:0),0);
    return {entry,score:score+(score>0&&entry.section===section?1:0)};
  }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,3).map(x=>x.entry);
}
