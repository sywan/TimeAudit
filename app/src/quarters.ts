import type {Entry} from './types.ts';

export function quarterKey(date:Date|string):string {
  const value=typeof date==='string'?new Date(date):date;
  return `${value.getUTCFullYear()}-Q${Math.floor(value.getUTCMonth()/3)+1}`;
}

export function quarterKeysForRange(start:number,end:number):string[] {
  // Include the preceding day: an entry starting just before a quarter boundary
  // can continue into the selected date.
  const from=new Date(start-86_400_000);
  const to=new Date(Math.max(start,end-1));
  const keys:string[]=[];
  for(let year=from.getUTCFullYear();year<=to.getUTCFullYear();year++){
    for(let q=1;q<=4;q++){
      const a=Date.UTC(year,(q-1)*3,1);
      const b=Date.UTC(year,q*3,1);
      if(b>from.getTime()&&a<=to.getTime())keys.push(`${year}-Q${q}`);
    }
  }
  return keys;
}

export function groupByQuarter(entries:Entry[]):Map<string,Entry[]> {
  const groups=new Map<string,Entry[]>();
  for(const entry of entries){
    const key=quarterKey(entry.startAt);
    groups.set(key,[...(groups.get(key)??[]),entry]);
  }
  for(const items of groups.values())items.sort((a,b)=>a.startAt.localeCompare(b.startAt)||a.id.localeCompare(b.id));
  return groups;
}
