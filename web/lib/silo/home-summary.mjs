// Home headline and its private/public line (owner, 10 Nov 2026, direction C "plain ledger"). Display only: every number arrives
// already formatted from the Home screen's existing reads (siloUnits for balances, siloUsd over the display-only price estimate).
// Nothing here is used for an amount that is signed or sent.

/**
 * @param {{anyOpen:boolean,concealed:boolean,totalText:string|null}} input
 * @returns {string} the headline without its full stop (the screen adds the orange dot)
 */
export function siloHomeHeadline({anyOpen,concealed,totalText}){
 if(!anyOpen)return 'nothing is open yet';
 if(concealed)return 'you have ••••';
 // Qualified on purpose: the total only counts the wallets that loaded and is a display-only price estimate.
 return totalText?`about ${totalText} across what loaded`:'your balance';
}

/**
 * One sentence per room. A room with a known balance says how much is in it (with its estimate in dollars when there is one);
 * a room without one says why, in the words the caller passes (its existing status sentence).
 * @param {{concealed:boolean,xmr:{amount:string|null,usd:string|null,state:string},sol:{amount:string|null,usd:string|null,state:string}}} input
 */
export function siloHomeSplit({concealed,xmr,sol}){
 if(concealed&&(xmr.amount!==null||sol.amount!==null))return 'Private and public amounts are hidden.';
 const room=(part,unit,word)=>part.amount===null?part.state:part.usd?`${part.usd} is ${word} (${part.amount} ${unit}).`:`${part.amount} ${unit} is ${word}.`;
 return `${room(xmr,'XMR','private')} ${room(sol,'SOL','public')}`;
}

// A Home tile is half a phone wide: "2.489995 SOL" does not fit, and an ellipsis hid the unit (owner, 22 Dec 2026).
// Decimals are cut, never rounded up, so a tile never shows more than the wallet holds; the unit always stays. The exact
// amount is on the coin's own screen. Text that is not "<number> <unit>" (Locked, Syncing…, a dollar value) is returned as is.
/** @param {string} text @param {number} [max] characters for the whole "<number> <unit>" */
export function siloTileAmount(text,max=9){
 const m=/^(\d[\d,]*)(?:\.(\d+))? (\S+)$/.exec(String(text));
 if(!m||text.length<=max)return text;
 const [,whole,decimals='',unit]=m,room=max-unit.length-1-whole.length-1;
 const kept=room>0?decimals.slice(0,room).replace(/0+$/,''):'';
 return `${whole}${kept?`.${kept}`:whole==='0'&&/[1-9]/.test(decimals)?`.${decimals.slice(0,decimals.search(/[1-9]/)+1)}`:''} ${unit}`;
}

// "what happened" on the app Home (owner, 22 Dec 2026): an empty list said "Nothing here yet" while Solana history was switched
// off in the build and Monero was locked. The list now says, per source, why it has nothing to show; "Nothing here yet" is
// kept for the one case where every source was really read and returned nothing.
const SOLANA_FEED={off:'Solana history is not switched on in this build.',locked:'Open your Solana wallet to see its history.',
 consent:'Solana history is not loading by itself. See Settings, Automatic loading.',loading:'Loading Solana history…',error:'Solana history could not be loaded.',
 busy:'Too many requests right now. Try Solana again in a minute.'};
const XMR_FEED={locked:'Monero is locked. Unlock it to see its history.',syncing:'Monero is syncing. Its history shows when that ends.',
 failed:'Monero could not sync, so its history is not checked.'};
/** @param {{solana:'off'|'locked'|'consent'|'loading'|'error'|'ready'|'busy',xmr:'off'|'setup'|'locked'|'syncing'|'failed'|'ready',count:number,where?:string}} input `where`: the Settings page that holds automatic loading */
export function siloHomeFeedState({solana,xmr,count,where='Automatic loading'}){
 const notes=[SOLANA_FEED[solana]?.replace('Settings, Automatic loading',`Settings, ${where}`),XMR_FEED[xmr]].filter(Boolean),busy=solana==='loading'||xmr==='syncing',failed=solana==='error'||solana==='busy'||xmr==='failed';
 if(count>0)return {empty:false,busy,title:'',notes};
 if(notes.length===0)return {empty:true,busy:false,title:'Nothing here yet',notes:['Money you get or send shows up here.']};
 return {empty:true,busy,title:busy?'Loading what happened…':failed?'Could not load everything':'History is not showing yet',notes};
}
