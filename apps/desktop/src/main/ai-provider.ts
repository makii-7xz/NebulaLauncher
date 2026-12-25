import type { AIIntegration } from '../../../../packages/shared/src/nebula-ai';
export type ProviderRequest = {owner?:string;messages:Array<{role:'user'|'assistant';content:string}>;section:string;signal:AbortSignal};
export interface AITransport {
  status(owner?:string):Promise<AIIntegration>;
  respond(request:ProviderRequest):Promise<string>;
}
export const unavailableAI:AITransport={
  async status(){return {state:'unconfigured',provider:null,model:null};},
  async respond(){throw Error('NebulaIA indisponível.');}
};
