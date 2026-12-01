export type MoneyPhaseName='pending'|'done'|'error';
export function moneyCoinAssets(assets:unknown):string[];
export function moneyCoinSrc(asset:string):string|null;
export function moneyCoins(assets:unknown,count?:number):{asset:string;src:string;index:number}[];
export function moneyCaption(kind:'send'|'conversion'|'entry',phase:MoneyPhaseName):{text:string;hint:string};
export function conversionMoneyPhase(state:unknown,opts?:{receiptConfirmed?:boolean;destinationIsXmr?:boolean}):MoneyPhaseName|null;
export function solanaSendMoneyPhase(input?:{sent?:unknown;pending?:unknown;outcome?:string|null;status?:string}):MoneyPhaseName|null;
export function xmrSendMoneyPhase(input?:{attempted?:boolean;failed?:boolean;checkedInclusion?:boolean;error?:boolean}):MoneyPhaseName|null;
