export function parseContacts(source:string){
 const unique=new Set<string>(), invalid=new Set<string>();
 let duplicates=0;
 // Outlook display names may contain spaces or a comma. Keep unrecognised
 // tokens visible, so a bad address cannot silently disappear from the batch.
 const tokens=source.replace(/(?:^|[;\n\r,])(?:[ \t]*"[^"\r\n]*"[ \t]*|[^<>;,@\r\n]*)<([^<>;\r\n]+)>/g,' $1 ')
   .toLowerCase().split(/[\s,;]+/).filter(Boolean);
 for(const token of tokens){
  const email=token.replace(/^mailto:/,'').replace(/^<([^<>]+)>$/,'$1');
  if(email.length>254||!/^[^<>@"\s]+@[^<>@"\s.]+(?:\.[^<>@"\s.]+)+$/.test(email)||email.includes('..')||email.startsWith('.')||email.includes('.@')){
   invalid.add(token);
  }else if(unique.has(email)) duplicates++;
  else unique.add(email);
 }
 const emails=[...unique];
 const error=invalid.size?'À corriger avant la création · '+[...invalid].slice(0,5).join(', ')+(invalid.size>5?'…':'')
  :emails.length>100?'Limite de 100 contacts distincts par lot.':!emails.length?'Indiquez au moins une adresse e-mail.':'';
 return {emails,duplicates,error};
}
