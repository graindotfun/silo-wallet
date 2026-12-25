// A time for people, always in English (Silo is English only): "Today, 9:47 PM", "Yesterday, 9:47 PM", "Dec 17, 9:47 PM",
// "Dec 17, 2025, 9:47 PM" in another year. Never the raw ISO string.
export function siloWhen(ms,now=Date.now()){
 if(typeof ms!=='number'||!Number.isFinite(ms))return 'not recorded';
 const date=new Date(ms),today=new Date(now),time=date.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
 const day=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime(),delta=Math.round((day(today)-day(date))/86400000);
 if(delta===0)return `Today, ${time}`;
 if(delta===1)return `Yesterday, ${time}`;
 const sameYear=date.getFullYear()===today.getFullYear();
 return `${date.toLocaleDateString('en-US',{month:'short',day:'numeric',...(sameYear?{}:{year:'numeric'})})}, ${time}`;
}
