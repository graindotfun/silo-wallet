import {siloInApp} from '@/lib/silo/app-shell.mjs';
import {SiloInfoButton} from './silo-app-ui';
/** What a new wallet holder must know before Create, stated plainly instead of a mandatory tick (Sol, 23 October 2026,
 * UX consultation Q4): self-custody, backup plus passphrase, no reset, browser storage, beta. Shown before the button on
 * every screen size; never only after creation. */
export function SiloCustodyNote({testKey=false,extra}:{testKey?:boolean;extra?:string}){
 // iPhone app: the one fact that cannot be undone stays in view before Create; the rest is one tap away (owner, 19 Dec 2026).
 if(siloInApp())return <div className="silo-custody silo-custody-short" role="note"><p>{testKey?'Test funds only. ':''}Only you hold this key. Lose the phone or delete the app without a backup and the wallet is gone; Silo can&rsquo;t reset it.{extra?<><br/>{extra}</>:null}</p>
  <SiloInfoButton title="Before you create" guide="keys"><ul>
   <li>{testKey?'A devnet test key for test funds only.':'Self-custody: only you hold this key.'}</li>
   <li>Your backup file and this passphrase are the only way back. Silo can&rsquo;t reset it.</li>
   <li>Deleting the app without a backup loses the wallet.</li>
   <li>Beta, not externally audited. Use small amounts.</li>
   <li>While the wallet is unlocked, the app can use the key. Lock it when you are done.</li></ul></SiloInfoButton></div>;
 return <div className="silo-custody" role="note">
  <ul>
   <li>{testKey?'A devnet test key for test funds only.':'Self-custody: only you hold this key.'}</li>
   <li>Your backup file and this passphrase are the only way back. Silo can&rsquo;t reset it.</li>
   <li>Clearing this browser&rsquo;s data without a backup loses the wallet.</li>
   {extra&&<li>{extra}</li>}
   <li>Beta, not externally audited. Use small amounts.</li>
  </ul>
  <details><summary>While the wallet is unlocked</summary><p>Code running on this page can use the key while the wallet is unlocked. Lock it when you are done.</p></details>
 </div>;
}
