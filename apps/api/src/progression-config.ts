import type {CosmeticView,ProgressCategory,Rarity,SeasonView} from '../../../packages/shared/src/progression';

export const progressionConfig={
  timezone:'America/Sao_Paulo',
  firstLevelXp:100,
  levelIncrement:50,
  // Rules apply to independently persisted community activity.
  sources:{
    friendship:{xp:25,daily:3,label:'Amizade estabelecida'},
    community:{xp:20,daily:3,label:'Participação em comunidade'},
    conversation:{xp:10,daily:1,label:'Conversa na comunidade'},
    space:{xp:30,daily:2,label:'Space criado'},
    activity:{xp:20,daily:3,label:'Atividade criada'},
    participation:{xp:15,daily:3,label:'Inscrição em atividade'},
  },
  achievements:[
    {id:'first-friend',name:'Primeiro contato',description:'Estabeleça uma amizade.',category:'social',rarity:'common',source:'friendship',goal:1,xp:20,hidden:false},
    {id:'community-member',name:'Em comunidade',description:'Participe de uma comunidade.',category:'community',rarity:'common',source:'community',goal:1,xp:20,hidden:false},
    {id:'space-founder',name:'Fundador de Space',description:'Crie um Space.',category:'exploration',rarity:'rare',source:'space',goal:1,xp:30,hidden:false},
    {id:'event-organizer',name:'Organizador',description:'Crie três atividades em Spaces.',category:'event',rarity:'rare',source:'activity',goal:3,xp:40,hidden:false},
    {id:'regular',name:'Presença constante',description:'Inscreva-se em cinco atividades.',category:'activity',rarity:'epic',source:'participation',goal:5,xp:60,hidden:false},
    {id:'secret',name:'Constelação',description:'Registre dez atividades elegíveis.',category:'special',rarity:'legendary',source:'all',goal:10,xp:80,hidden:true},
  ] as {id:string;name:string;description:string;category:ProgressCategory;rarity:Rarity;source:string;goal:number;xp:number;hidden:boolean}[],
  missions:[
    {id:'daily-chat',name:'Conversa do dia',description:'Converse em uma comunidade hoje.',type:'daily',source:'conversation',goal:1,xp:15},
    {id:'weekly-play',name:'Agenda da semana',description:'Inscreva-se em duas atividades na semana.',type:'weekly',source:'participation',goal:2,xp:35},
    {id:'first-friend',name:'Primeira amizade',description:'Estabeleça uma amizade.',type:'permanent',source:'friendship',goal:1,xp:20},
    {id:'first-space',name:'Seu primeiro Space',description:'Crie um Space.',type:'special',source:'space',goal:1,xp:25},
  ] as {id:string;name:string;description:string;type:'daily'|'weekly'|'special'|'permanent';source:string;goal:number;xp:number}[],
  cosmetics:[
    {id:'violet-theme',name:'Violeta profundo',description:'Paleta violeta para o perfil.',category:'theme',colors:['#8B5CF6','#21152F','#C4A0FF'],requirement:'level:2'},
    {id:'cyan-frame',name:'Moldura ciano',description:'Contorno ciano no avatar.',category:'frame',colors:['#22D3EE'],requirement:'achievement:community-member'},
    {id:'crimson-theme',name:'Vermelho rubi',description:'Paleta vermelha para o perfil.',category:'theme',colors:['#EF4444','#30151D','#FCA5A5'],requirement:'level:3'},
    {id:'glow-effect',name:'Brilho violeta',description:'Brilho ao redor do avatar.',category:'effect',colors:['#A855F7'],requirement:'mission:weekly-play'},
    {id:'prism-avatar',name:'Prisma',description:'Avatar geométrico em tons ciano.',category:'avatar',colors:['#22D3EE','#12304A','#A5F3FC'],requirement:'level:3'},
    {id:'orbit-banner',name:'Órbitas',description:'Banner geométrico para a capa do perfil.',category:'banner',colors:['#8B5CF6','#10152E'],requirement:'achievement:space-founder'},
    {id:'star-decoration',name:'Estrela de comunidade',description:'Estrela ao lado do nome no perfil.',category:'decoration',colors:['#C4A0FF'],requirement:'achievement:community-member'},
  ] as Omit<CosmeticView,'ownedAt'|'equipped'>[],
  // Add real, scheduled seasons here. An empty list means no active season.
  seasons:[] as SeasonView[],
};
export function levelFor(xp:number){
  let level=1,start=0,step=progressionConfig.firstLevelXp;
  while(xp>=start+step){start+=step;level++;step+=progressionConfig.levelIncrement;}
  return {level,levelStart:start,nextLevelXp:start+step};
}
