// Plain words for the iPhone app's faults, empty states and next steps, in one table (owner, 23 Dec 2026).
// Rule: first what happened to the money or the wallet, then the one thing to do. Pure text: nothing here decides anything, reads a
// wallet or touches the network. A message that is not in the table is shown as it was written, so no warning can get lost here.

/** [what the wallet code says, what a person reads]. The first match wins. */
const FAULTS=[
 [/^Public balances were not checked\./,'Your Solana balance could not be loaded. Your money is where it was. Try again in a minute.'],
 [/^Wallet changed or disconnected\./,'Solana was locked, so its balance was cleared from the screen. Unlock it to see it again.'],
 [/^Activity is unavailable or incomplete\./,'What happened could not be loaded. A payment you sent may still be on its way, so do not send it again yet.'],
 [/^Sync or encrypted cache save did not finish\./,'Monero could not finish checking. Your money is where it was. Try again when the connection is better, and keep your last backup.'],
 [/^The wallet engine or node check could not open this wallet\./,'Monero could not reach its network, so this wallet did not open. Nothing was changed. Check your connection and try again.'],
 [/^The wallet engine did not start\./,'Monero did not start on this phone. Nothing was made or changed. Close Silo, open it and try again.'],
 [/^The wallet files could not be reached/,'Silo could not load a part it needs. No wallet was made or changed. Check your connection, then open Silo again.'],
 [/^The site did not deliver the wallet files\./,'Silo could not load a part it needs. No wallet was made or changed. Try again later.'],
 [/^This page was delivered without the browser isolation/,'Monero cannot open in this version of the app. No wallet was made or changed. Write to the team.'],
 [/^This browser could not reserve the wallet for this tab\./,'This wallet looks open somewhere else. Close Silo, open it and try again.'],
 [/^This browser's local wallet storage could not be/,'Silo could not read what is saved on this phone. Nothing was changed. Close Silo, open it and try again.'],
 [/^Nothing was decrypted: this passphrase does not open this backup\./,'That passphrase does not open this wallet. Nothing was changed. Check capital letters, spaces and the keyboard language.'],
 [/^Nothing was decrypted: the passphrase could not be used\./,'That passphrase could not be used. Nothing was changed. Type it again.'],
 [/^Nothing was decrypted\. Check the passphrase/,'That did not open. Nothing was changed. Check the passphrase, and that the backup is for this network.'],
 [/^The stored backup could not be read\./,'The wallet saved on this phone could not be read. Nothing was changed. Keep your backup file and write to the team.'],
 [/^Sync this wallet successfully before preparing/,'Monero has not finished checking yet. You can send as soon as it does.'],
 [/^Transfer review could not be prepared\./,'This payment could not be prepared. Nothing was sent. Check the address and the amount, then try again.'],
 [/^The action could not be completed\. Keep any saved signature/,'That did not finish. Keep any saved signature, and look at what happened to this payment before you send again, so you do not pay twice.'],
];
/** @param {string} text @returns {{line:string,code:string|null}} what to read, and the technical part for the team */
export function siloFault(text){
 const said=String(text??''),codes=said.match(/\[(?:silo|backup)[^\]]*\]/g)??[],bare=said.replace(/\s*\[(?:silo|backup)[^\]]*\]/g,'').trim();
 const plain=FAULTS.find(([pattern])=>pattern.test(bare));
 if(!plain){const cut=bare.search(/ Reason: /),kept=cut>0?bare.slice(0,cut):bare;if(cut>0)codes.unshift(bare.slice(cut+9));return {line:kept,code:codes.length?codes.join(' '):null};}
 // "Part of your balance is still confirming" is about money, so it stays in sight and not in the technical part.
 const reason=/Reason: (.+)$/.exec(bare)?.[1]??null,waiting=/(Part of your balance is still confirming.*)$/.exec(bare)?.[1]??null;
 if(reason)codes.unshift(waiting?reason.replace(waiting,'').trim():reason);
 return {line:waiting?`${plain[1]} ${waiting}`:plain[1],code:codes.length?codes.join(' '):null};
}

/** Clock time on the person's own phone: "9:12". */
export function siloClock(ms){const date=new Date(ms);return `${date.getHours()}:${String(date.getMinutes()).padStart(2,'0')}`;}

export const SILO_OFFLINE={tag:'You\u2019re offline. Nothing is lost.',title:'What still works offline',
 line:'Showing your address, locking, contacts and your backup. Sending and swapping wait for a connection.',why:'You\u2019re offline. Sending waits for a connection.'};

/**
 * Receive, before there is an address to show: what is missing, in one sentence, and the one button that fixes it.
 * @param {{name:string,state:'none'|'locked'|'backup'|'opening'}} input
 */
export function siloReceiveStep({name,state}){
 if(state==='backup')return {title:'First, save your backup',line:'Your address opens right after. That way nobody can send you money you could lose with the phone.',time:'About a minute',button:'Save my backup',go:'backup'};
 if(state==='locked')return {title:`${name} is locked`,line:'Unlock it and your address opens here.',time:null,button:`Unlock ${name}`,go:'wallet'};
 if(state==='none')return {title:`First, set up ${name}`,line:'It gets its own address, made on this phone.',time:null,button:`Set up ${name}`,go:'wallet'};
 return {title:`${name} is opening`,line:'Your address shows here as soon as it is ready.',time:null,button:null,go:null};
}

/** The backup line on the coin page. "Saved and proven" only when this wallet's own check passed. */
export function siloBackupWord({needsBackup,savedAt,inFile},day){
 if(needsBackup)return 'Not saved yet';if(savedAt&&inFile===false)return 'Not in your last file';
 return savedAt?`Saved ${day(savedAt)}`:'Saved and proven';
}

/** Who sees what, per coin. The same facts as lib/silo/disclosures.mjs in plain words; it is the one place the app keeps them. */
export const SILO_WHO={
 sol:{title:'Solana is public',rows:[['Anyone','Your address, your balance, and every payment with its amount.'],
  ['Silo\u2019s server','Your address, your IP address and the time, when it loads your balance and activity. It runs on Cloudflare, which sees the same.'],
  ['Alchemy, the data provider','Your address and the payments it looks up. Not your IP address.'],
  ['Nobody','Your keys and your passphrase. They stay on this phone.']]},
 xmr:{title:'Monero is private',rows:[['Anyone','That a payment happened, and when. Not the amount, not who paid whom.'],
  ['The Monero node','Your IP address and when you connect. Grain runs it.'],
  ['Someone holding your phone','Only if you put the countdown on your lock screen: that money is settling, and about when. Never the amount.'],
  ['Nobody','Your keys, your passphrase and your view key. They stay on this phone.']]},
 evm:{title:'Ethereum, Base and BNB are public',rows:[['Anyone','Your address, your balances, and every payment with its amount. It is the same address on all three.'],
  ['Silo\u2019s server','Your address, your IP address and the time, when it loads your balances. A payment you send goes through it too. It runs on Cloudflare, which sees the same.'],
  ['The data provider','Your address, and the payment you send. Not your IP address.'],
  ['Nobody','Your keys and your passphrase. They stay on this phone.']]},
 swap:{title:'A swap links the two',rows:[['Anyone','The Solana side: your address, the amount and the time.'],
  ['Grain, the other side of the swap','Both sides: the Solana address and the Monero that belongs to the same swap. Grain also runs Silo\u2019s server.'],
  ['PublicNode, a public Solana service','Your IP address, the swap, and the Solana transactions this phone sends for it, with your Solana address. This phone asks it directly, so it does not depend on Silo\u2019s word alone.'],
  ['What stays private','What you do with the Monero after the swap has ended.']]},
};

/** Is what was typed more than the limit? Only for the hint while typing: the payment's own checks decide. */
export function siloOverCap(text,capAtomic,decimals){
 const match=/^(\d*)(?:\.(\d*))?$/.exec(String(text??'').trim());if(!match||!(match[1]||match[2])||!/^\d+$/.test(String(capAtomic)))return false;
 const part=(match[2]??'').slice(0,decimals).padEnd(decimals,'0'),rest=/[1-9]/.test((match[2]??'').slice(decimals));
 const atomic=BigInt((match[1]||'0')+part)+(rest?1n:0n);return atomic>BigInt(capAtomic);
}
