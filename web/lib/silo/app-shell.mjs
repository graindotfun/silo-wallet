// The iOS app shell (apps/silo-ios/Resources/ios-shell.js) defines __SILO_IOS__ before the wallet page runs. Only app layout,
// wording and navigation history read this; wallet logic, keys, backups and signing never branch on it. The web wallet and
// the Android app are unchanged.
export function siloInApp(){return typeof globalThis!=='undefined'&&Boolean(globalThis.__SILO_IOS__);}

// Screens one level below a tab: a wallet, Send, Move to private and every Settings page except the Settings list.
// In the app there are no tabs (owner, 21 Dec 2026): Home is the only root, so Swap, Activity and the Settings list are one
// level down too, and a Settings page is two.
/** @param {string} hash @param {string} [moveHash] @param {boolean} [inApp] */
export function siloNavDepth(hash,moveHash,inApp=false){
 if(hash===moveHash)return 1;
 const [view,slot]=String(hash).replace(/^#/,'').split('/'),page=view==='settings'&&Boolean(slot)&&slot!=='index';
 if(inApp&&view==='silos')return slot==='index'?2:/-(in|out|edit)$/.test(slot??'')?4:3;// Home, Monero, the silos, one silo, a change to it
 if(inApp)return page||(view==='swap'&&slot==='way')?2:view==='overview'?0:1;
 return view==='wallets'||view==='send'||page?1:0;
}

// In the app a deeper screen is a new history entry, so the iOS edge swipe (and the screen's own back button) return to the
// screen it was opened from. Going back to Home replaces the entry. On the web, where the page's router owns history, every move
// replaces the entry as before. Opening the screen already shown asks it to bring its main element into view instead.
/** @param {string} to @param {{moveHash?:string,inApp?:boolean}} [options] */
export function siloGo(to,{moveHash,inApp=siloInApp()}={}){
 const from=location.hash||'#overview/xmr';
 if(to===from){dispatchEvent(new CustomEvent('silo-nav-again',{detail:to}));return 'again';}
 const kind=hash=>String(hash).replace(/^#/,'').split('/')[0],deeper=siloNavDepth(to,moveHash,inApp),here=siloNavDepth(from,moveHash,inApp);
 const push=inApp&&(deeper>here||(deeper>0&&kind(to)!==kind(from)));
 const state=history.state&&typeof history.state==='object'?history.state:{};
 if(push)history.pushState({...state,siloFrom:from},'',to);else{const keep=deeper>0&&typeof state.siloFrom==='string'?state:null;history.replaceState(keep,'',to);}
 dispatchEvent(new HashChangeEvent('hashchange'));
 if(kind(to)!==kind(from)||deeper!==here)scrollTo(0,0);
 return push?'push':'replace';
}

// The back button of a deeper screen: in the app it walks history (the same step as the edge swipe); elsewhere it opens the parent.
/** @param {string} parent @param {{moveHash?:string,inApp?:boolean}} [options] */
export function siloBack(parent,{moveHash,inApp=siloInApp()}={}){
 const state=history.state&&typeof history.state==='object'?history.state:null;
 if(inApp&&state&&typeof state.siloFrom==='string'){history.back();return 'back';}
 return siloGo(parent,{moveHash,inApp});
}
