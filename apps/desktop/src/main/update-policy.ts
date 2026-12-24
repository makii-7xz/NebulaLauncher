export function updateMustWait(state:{game:boolean;recording:boolean;voice:boolean}):boolean {
  return state.game||state.recording||state.voice;
}
