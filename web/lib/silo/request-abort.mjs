/** Link only cancellation; it grants no provider or wallet authority. */
export function linkSiloRequestAbort(signal,controller){
 if(!signal)return ()=>{};
 const abort=()=>controller.abort();
 signal.addEventListener('abort',abort,{once:true});
 if(signal.aborted)abort();
 return ()=>signal.removeEventListener('abort',abort);
}
