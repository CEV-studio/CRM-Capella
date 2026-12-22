// Un même moteur pour la fiche, l’aperçu par destinataire et le contrôle avant envoi.
export const mailFields={
  prenom:"Prénom",nom:"Nom",contact:"Prénom et nom",societe:"Entreprise",entreprise:"Entreprise",
  email:"Adresse e-mail",telephone:"Téléphone",ville:"Ville",code_postal:"Code postal",
  commercial:"Commercial connecté",ref:"Référence",siren:"SIREN",pdl:"PDL",pce:"PCE",
  fournisseur:"Fournisseur",date_echeance:"Date d’échéance",
} as const;
export type Fields=Record<keyof typeof mailFields,string>;
export type MailContent={subject:string;body:string};
export type Template=MailContent & {id:string;name:string;personal?:boolean};

export function mailVariables(source:{
  prenom?:string|null;nom?:string|null;company?:string|null;mail?:string|null;phone?:string|null;
  city?:string|null;postcode?:string|null;ref?:string|null;siren?:string|null;pdl?:string|null;pce?:string|null;
  fournisseur?:string|null;expiry?:string|null;
},commercial:string):Fields {
  const clean=(s?:string|null)=>s?.trim()||"";
  const prenom=clean(source.prenom),nom=clean(source.nom),email=clean(source.mail);
  const company=clean(source.company);
  const societe=company.toLowerCase()===email.toLowerCase()?"":company;
  const date=clean(source.expiry);
  return {prenom,nom,contact:[prenom,nom].filter(Boolean).join(" "),societe,entreprise:societe,email,
    telephone:clean(source.phone),ville:clean(source.city),code_postal:clean(source.postcode),commercial:clean(commercial),
    ref:clean(source.ref),siren:clean(source.siren),pdl:clean(source.pdl),pce:clean(source.pce),
    fournisseur:clean(source.fournisseur),date_echeance:/^\d{4}-\d{2}-\d{2}/.test(date)?date.slice(0,10).split("-").reverse().join("/"):date};
}

export function personalize(content:MailContent,fields:Partial<Fields>){
  const missing=new Set<string>(),unknown=new Set<string>(),fallbacks=new Set<string>();
  const fill=(text:string)=>text.replace(/\{\{([^{}]*)\}\}|\{([^{}\r\n]+)\}/g,(token:string,full?:string,short?:string)=>{
    const expr=full??short??"";
    const split=expr.indexOf("|");
    const key=(split<0?expr:expr.slice(0,split)).trim().toLowerCase();
    if(!Object.hasOwn(mailFields,key)){unknown.add(token);return token;}
    const value=fields[key as keyof Fields]?.trim();
    if(value)return value;
    if(split>=0){fallbacks.add(key);return expr.slice(split+1).trim();}
    missing.add(key);return token;
  }).replace(/[ \t]+,/g,",");
  const subject=fill(content.subject).trim(),body=fill(content.body).trim();
  const invalid=!!(unknown.size||missing.size||!subject||!body||/\r|\n/.test(subject)||hasRawTags(subject+body));
  return {subject,body,missing:[...missing],unknown:[...unknown],fallbacks:[...fallbacks],invalid};
}
export function hasRawTags(text:string){
  return /\{\{|\}\}|\{[^{}\r\n]+\}/.test(text);
}

export function dayAfterVisit(day:string) {
  const d=new Date(day+"T12:00:00Z");
  d.setUTCDate(d.getUTCDate()+2);
  while(d.getUTCDay()===0||d.getUTCDay()===6)d.setUTCDate(d.getUTCDate()+1);
  return d.toISOString().slice(0,10);
}

export function slots(day:string,time:string,minutes:number,count:number){
  const date=new Date(day+"T12:00:00Z");
  if(!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10)!==day ||
     !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)||![0,10,15,30].includes(minutes))return [];
  let at=Number(time.slice(0,2))*60+Number(time.slice(3));
  return Array.from({length:count},(_,i)=>{
    if(i>0&&minutes&&at>=18*60){
      do{date.setUTCDate(date.getUTCDate()+1);}while([0,6].includes(date.getUTCDay()));
      at=9*60;
    }
    const hour=String(Math.floor(at/60)).padStart(2,"0")+":"+String(at%60).padStart(2,"0");
    at+=minutes;
    return {day:date.toISOString().slice(0,10),hour};
  });
}

export const sampleFields=mailVariables({prenom:"Camille",nom:"Martin",mail:"camille@example.test",company:"Atelier des Lilas",
 phone:"01 00 00 00 00",city:"Lille",postcode:"59000",ref:"CE-001",siren:"000000000",pdl:"00000000000001",pce:"00000000000002",
 fournisseur:"Énergie Démo",expiry:"2027-11-30"},"Alex Moreau");
