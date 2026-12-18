// Explicit labels only. The operator validates each value before use.
export function invoiceHints(text:string){
 const hints:{label:string;value:string}[]=[];
 const seen=new Set<string>();
 for(const match of text.toUpperCase().matchAll(/\b(SIRET|PDL|PRM|PCE)\b[\s:.°N-]{0,20}((?:\d[ .-]?){13}\d)(?![ .-]?\d)/g)){
  const value=match[2].replace(/\D/g,'');
  if(seen.has(match[1]+value))continue;
  hints.push({label:match[1],value});seen.add(match[1]+value);
 }
 return hints.slice(0,12);
}
