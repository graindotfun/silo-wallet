'use client';
import {siloInApp} from '@/lib/silo/app-shell.mjs';
import {siloFault} from '@/lib/silo/app-words.mjs';

/** A fault in plain words inside the iPhone app, with the technical part one tap away. On the website the text is shown as it was.
 * Kept in its own small file: the money screens use it, and it brings nothing else with it. */
export function SiloFaultText({text}:{text:string}){
 if(!siloInApp())return <>{text}</>;
 const {line,code}=siloFault(text);return <>{line}{code&&<details className="silo-fault-code"><summary>Details for the team</summary><code>{code}</code></details>}</>;
}
