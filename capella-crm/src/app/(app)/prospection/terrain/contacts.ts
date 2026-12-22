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


type VisitRow={email:string;company:string;first:string;last:string;phone:string;city:string};
const empty={company:'',first:'',last:'',phone:'',city:''};
export function parseVisitRows(source:string){
 const lines=source.replace(/^\uFEFF/,'').split(/\r\n?|\n/);
 while(lines.length&&!lines[0].trim())lines.shift();
 const header=lines[0]||'';
 const sep=header.includes('\t')?'\t':header.includes(';')?';':',';
 const columns=header.split(sep).map(s=>s.normalize('NFD').toLowerCase().replace(/[^a-z]/g,''));
 const index=(...names:string[])=>columns.findIndex(key=>names.includes(key));
 const mail=index('email','mail','adresseemail','adressemail','courriel');
 if(mail<0||header.includes('@')){
  const result=parseContacts(source);
  return {...result,rows:result.emails.map(email=>({...empty,email})),table:false};
 }
 const rows:VisitRow[]=[],seen=new Set<string>(),invalid:number[]=[];
 let duplicates=0;
 for(let i=1;i<lines.length;i++){
  if(!lines[i].trim())continue;
  const cells=lines[i].split(sep).map(s=>s.trim().replace(/^"(.*)"$/,'$1').replace(/""/g,'"'));
  const entry=parseContacts(cells[mail]||'');
  if(cells.length>columns.length||entry.error||entry.emails.length!==1||entry.duplicates){invalid.push(i+1);continue;}
  const email=entry.emails[0];
  if(seen.has(email)){duplicates++;continue;}
  seen.add(email);
  const get=(...names:string[])=>cells[index(...names)]||'';
  const [first,...rest]=get('contact','prenomnom','nomcomplet').split(/\s+/);
  const separate=index('prenom','nom')>=0;
  rows.push({email,company:get('entreprise','societe','raisonsociale','nomentreprise','nomdelentreprise','nomsociete','nomdelasociete'),first:separate?get('prenom'):first,
   last:separate?get('nom'):rest.join(' '),phone:get('telephone','tel','portable','mobile'),city:get('ville')});
 }
 const error=invalid.length?'Vérifiez les colonnes et l’adresse des lignes '+invalid.slice(0,8).join(', ')+'.':
   rows.length>100?'Limite de 100 contacts distincts par lot.':!rows.length?'Ajoutez des contacts sous l’en-tête.':'';
 return {rows,emails:rows.map(r=>r.email),error,duplicates,table:true};
}
