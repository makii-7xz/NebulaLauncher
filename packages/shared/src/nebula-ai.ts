export type NubiExpression = 'idle'|'happy'|'curious'|'thinking'|'surprised'|'sleepy'|'confused'|'error'|'loading'|'excited';
export type NubiPreferences = { enabled:boolean; visible:boolean; animations:boolean; reducedMotion:boolean; tips:boolean; opening:'panel'|'menu'; useContext:boolean };
export const defaultNubiPreferences: NubiPreferences = {enabled:true,visible:true,animations:true,reducedMotion:false,tips:false,opening:'panel',useContext:true};
export type AIConversation = {id:string; title:string; createdAt:string; updatedAt:string};
export type AIMessage = {id:string; conversationId:string; role:'user'|'assistant'; content:string; createdAt:string};
export type AIIntegration = {state:'unconfigured'|'configured'; provider:'Gemini'|null; model:string|null};
export type KnowledgeEntry = {id:string; title:string; section:string; text:string};
export interface NebulaAIApi {
  configurePersonalKey(key:string|null):Promise<AIIntegration>;
  preferences():Promise<NubiPreferences>; savePreferences(value:NubiPreferences):Promise<NubiPreferences>;
  integration():Promise<AIIntegration>;
  conversations(offset?:number):Promise<AIConversation[]>;
  create():Promise<AIConversation>; rename(id:string,title:string):Promise<void>; delete(id:string):Promise<void>; clear():Promise<void>;
  messages(id:string,offset?:number):Promise<AIMessage[]>;
  send(id:string,text:string,section:string,consent:boolean):Promise<{message:AIMessage; reply?:AIMessage; error?:string; matches:KnowledgeEntry[]; integration:AIIntegration}>;
  cancel(id:string):Promise<void>;
}
