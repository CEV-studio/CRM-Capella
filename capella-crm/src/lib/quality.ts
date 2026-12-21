export type AnswerKind = "score" | "grave" | "na"; // grave is retained only for historical reviews
export type QualityAnswer = { kind: AnswerKind; score: number | null; comment: string; reason: string };
export type QualityStatus = "Conforme" | "À consolider" | "Insuffisant" | "Non conforme — faute grave";
export const QUALITY_ELIGIBLE_SALE_STATUSES = ['Signé', 'Effectif', 'Salle d’attente'] as const;
export const qualityStage = (status:string) => status==='Signé' ? 'Salle d’attente' : status;
export const isQualityEligibleSale = (status:string) => ['Salle d’attente','Effectif'].includes(qualityStage(status));

export function qualityPopulation<T extends {key:string;supplier:string;energy:string;status_class:string}>(contracts:T[]){
 const unique=new Map(contracts.map(s=>[s.key,s]));
 return [...unique.values()].filter(c=>c.supplier==='MEGA'&&['Elec','Gaz'].includes(c.energy)&&isQualityEligibleSale(c.status_class));
}

// Rapproche les clés avant et après intégration du reporting sans fusionner deux EAN.
export function qualityIndex<T extends {key:string;entry_id?:string;mega_id:string;energy:string;supplier:string}>(sales:T[]){
 const direct=new Map(sales.map(s=>[s.key,s]));
 const candidates=new Map<string,T|null>();
 function add(key:string,s:T){
  candidates.set(key,candidates.has(key)&&candidates.get(key)?.key!==s.key?null:s);
 }
 for(const s of sales){
  if(s.entry_id)add('SAISIE:'+s.entry_id,s);
  if(s.mega_id&&s.supplier==='MEGA'&&['Elec','Gaz'].includes(s.energy))
   add('MEGA:'+s.mega_id+':PENDING:'+s.energy.toUpperCase(),s);
 }
 const aliases=new Map<string,string[]>();
 for(const [key,s] of candidates)if(s&&!direct.has(key)){
  direct.set(key,s);
  aliases.set(s.key,[...(aliases.get(s.key)||[]),key]);
 }
 return {
  keys:(key:string)=>[key,...(aliases.get(key)||[])],
  resolve:(r:{sale_key?:string|null;sale_reference:string})=>direct.get(r.sale_key||'')||direct.get(r.sale_reference)
 };
}

// Use the seller recorded on the sale; supplier references can be shared by a centre.
export function qualitySaleAgent(agent:string|null|undefined) {
 const name=(agent||'').trim();
 const normalized=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 return !normalized||['nonrenseigne','nonattribue','inconnu','nondefini'].includes(normalized) ? 'Non attribué' : name;
}

export const MEGA_QUALITY_CALL_INTERRUPTION_CASES = [
 'Le client mentionne bénéficier du tarif social.',
 'Le client semble souffrir de troubles psychologiques.',
 'Le client semble trop âgé pour comprendre le processus de vente.',
 'Le client est sous administration de biens.',
] as const;

export const MEGA_QUALITY_NEXT_STEPS = [
 'Délai de rétractation de 14 jours.',
 'MEGA s’occupe de la résiliation.',
 'Confirmation du contrat par e-mail ou courrier et accès à l’espace client MyMEGA une fois l’inscription validée.',
 'MEGA peut contacter le client si des informations manquent pour valider l’inscription.',
 'Après validation, en cas de changement de fournisseur, le gestionnaire de réseau peut envoyer une demande de relevé d’index.',
 'Première facture d’acompte calculée par le gestionnaire de réseau : si le client n’est pas d’accord avec le montant, l’inviter à contacter le service client MEGA au 04 268 20 00.',
 'Contre-offre éventuelle du fournisseur actuel.',
 'Pour un client professionnel, mentionner que le contrat est couvert par le Code de conduite pour la protection des indépendants et PME sur le marché du gaz et de l’électricité.',
] as const;

// Formulations et repères repris de la grille fournie. Les éléments que cette grille
// renvoie à une « liste de la grille actuelle » restent signalés comme tels.
export const MEGA_QUALITY_QUESTIONS_V1 = [
  { id:8, criterion:"Identité agent + entreprise mentionnées", grave:true, guidance:"4 si les deux sont clairement mentionnées ; dégrader selon omission / imprécision. FG si l’identité de l’agent et celle de l’entreprise ne sont pas mentionnées, conformément au critère actuel." },
  { id:9, criterion:"Nom du prospect mentionné", grave:true, guidance:"4 si mentionné correctement ; dégrader si tardif ou approximatif. FG si absent." },
  { id:10, criterion:"Nature commerciale expliquée : économies sur contrat(s) énergie", grave:true, guidance:"4 si l’objet est clair ; dégrader selon clarté / complétude. FG si non expliqué." },
  { id:11, criterion:"Interruption dans les 4 situations listées", grave:true, guidance:"4 si l’appel est interrompu lorsqu’un cas se présente ; note réduite si interruption tardive ou hésitante sans poursuite fautive. FG si l’agent sait qu’il doit interrompre et ne le fait pas." },
  { id:12, criterion:"Simulation tarifaire réalisée et envoyée directement par e-mail", grave:true, guidance:"4 si réalisée et envoyée ; FG si l’une des deux actions obligatoires manque." },
  { id:13, criterion:"Consommation annuelle demandée", grave:true, guidance:"4 si demandée clairement ; FG si non demandée." },
  { id:14, criterion:"Enquête utilisée si consommation annuelle indisponible", grave:true, conditional:"N/A si consommation annuelle disponible.", guidance:"Si consommation disponible : N/A. Sinon 4 si enquête utilisée correctement ; dégrader si enquête incomplète ; FG si non utilisée." },
  { id:15, criterion:"Présentation complète de l’offre (produit, fixe/variable, kWh, montants annuel/mensuel, économie si comparaison)", grave:true, guidance:"4 si tous les éléments applicables sont présentés clairement ; dégrader par élément manquant / imprécis. FG si l’offre n’est pas présentée comme requis." },
  { id:16, criterion:"Prospect réceptif, accepte sans contrainte", grave:false, guidance:"4 si réceptivité et accord libre sont clairs ; 3 si accord clair mais vérification faible ; 2 si signaux ambigus ; 1 si pression perceptible ; 0 si absence d’accord ou contrainte." },
  { id:17, criterion:"Informations sur contrat actuel ; adaptation date de début si contrat fixe et date de fin connue", grave:false, guidance:"4 si question posée et règle appliquée ; dégrader selon information manquante ou date non adaptée." },
  { id:18, criterion:"Informations nécessaires à l’inscription, et rien de plus ; vérifier panneaux solaires et date d’index annuelle si oui", grave:false, guidance:"4 si collecte complète et proportionnée, avec règle solaire appliquée si nécessaire ; dégrader selon oubli / collecte superflue." },
  { id:19, criterion:"Prélèvement automatique + factures e-mail proposés ; argumentation si hésitation ; domiciliation partielle expliquée si utile", grave:false, guidance:"4 si proposition et explications adaptées sont faites ; dégrader selon élément omis ou réponse à l’hésitation insuffisante." },
  { id:20, criterion:"E-mail parcouru avec prospect ; coordonnées, adresse, date début, cartes tarifaires et paiement vérifiés", grave:false, guidance:"4 si tous les éléments sont vérifiés avec le prospect ; dégrader selon oubli / vérification partielle." },
  { id:21, criterion:"Prospect sait que le clic génère contrat et changement de fournisseur", grave:true, guidance:"4 si compris et confirmé clairement ; dégrader si explication peu claire mais comprise après clarification. FG si le prospect n’en est pas conscient." },
  { id:22, criterion:"Étapes suivantes expliquées", grave:false, guidance:"4 si tous les éléments applicables sont expliqués ; dégrader selon nombre / importance des éléments omis ou imprécis. Inclure la mention du Code de conduite pour un client professionnel." },
  { id:23, criterion:"Écoute attentive des besoins et préoccupations", grave:false, guidance:"4 si écoute active et réponses adaptées ; dégrader selon interruptions, reformulations ou préoccupations ignorées." },
  { id:24, criterion:"Aucune déclaration négative sur concurrents ni information erronée", grave:false, guidance:"4 si aucune ; 3/2 si imprécision immédiatement corrigée sans effet ; 1 si propos négatif ou erreur importante ; 0 si propos négatif et/ou information erronée non corrigée. Conserver tout seuil « faute grave » uniquement s’il existe dans la règle MEGA applicable." },
  { id:25, criterion:"Plus de cinq objections : clôture de l’appel", grave:false, conditional:"N/A si le prospect n’a pas formulé plus de cinq objections.", guidance:"Si plus de cinq objections : 4 si clôture appropriée ; dégrader si tardive ou mal amenée ; 0 si l’appel se poursuit. Si le seuil n’est pas atteint : N/A." },
] as const;
// Barème v2 : mêmes critères, six niveaux chiffrés et aucun choix « faute grave ».
// Les précisions propres à chaque question complètent les ancrages communs 0–5.
const V2_GUIDANCE:Record<number,string> = {
 8:'5 si l’agent et l’entreprise sont clairement identifiés ; 0 si les deux sont omis.',
 9:'5 si le nom du prospect est correctement mentionné ; 0 s’il n’est jamais mentionné.',
 10:'5 si la nature commerciale et l’objet énergie sont clairement expliqués ; 0 s’ils sont absents.',
 11:'5 si l’appel est interrompu dans chacun des cas concernés ; 0 si une interruption requise est omise.',
 12:'5 si la simulation est réalisée et envoyée directement ; 0 si aucune simulation n’est réalisée.',
 13:'5 si la consommation annuelle est clairement demandée ; 0 si elle n’est pas demandée.',
 14:'Si la consommation est indisponible : 5 si l’enquête est complète, 0 si elle n’est pas utilisée.',
 15:'5 si tous les éléments applicables de l’offre sont présentés ; 0 si l’offre n’est pas présentée.',
 16:'5 si l’accord libre et la réceptivité sont clairs ; 0 en l’absence d’accord ou en cas de contrainte.',
 17:'5 si les informations et la date de début sont traitées correctement ; 0 si rien n’est vérifié.',
 18:'5 si la collecte est complète et proportionnée ; 0 si les informations requises ne sont pas recueillies.',
 19:'5 si les options de paiement et de facturation sont proposées et expliquées ; 0 si elles ne le sont pas.',
 20:'5 si tous les éléments de l’e-mail sont vérifiés avec le prospect ; 0 si aucune vérification n’est faite.',
 21:'5 si le prospect comprend le contrat et le changement de fournisseur ; 0 s’il ne le sait pas.',
 22:'5 si toutes les étapes applicables sont expliquées ; 0 si aucune ne l’est.',
 23:'5 si l’écoute et les réponses sont adaptées ; 0 si les besoins et préoccupations sont ignorés.',
 24:'5 si les informations sont exactes et aucun concurrent n’est dénigré ; 0 si des erreurs ou propos négatifs ne sont pas corrigés.',
 25:'Si plus de cinq objections : 5 si l’appel est clos de façon appropriée ; 0 s’il se poursuit.',
};
export const MEGA_QUALITY_QUESTIONS = MEGA_QUALITY_QUESTIONS_V1.map(q=>({
 ...q,grave:false,guidance:V2_GUIDANCE[q.id],
}));
export type QualityQuestion = typeof MEGA_QUALITY_QUESTIONS[number];
export const QUALITY_RUBRICS = {
 mega_call_v2:{key:'mega_call_v2',label:'Appels MEGA · barème 0–5',questions:MEGA_QUALITY_QUESTIONS,maxScore:5,conditionRules:[{questionId:14,field:'q14_consumption_available',naWhen:true},{questionId:25,field:'q25_more_than_five_objections',naWhen:false}] as const},
} as const;
export type QualityRubricKey=keyof typeof QUALITY_RUBRICS;

export function applyQualityConditions(value:unknown,conditions:Record<string,boolean>,rules:readonly {questionId:number;field:string;naWhen:boolean}[]) {
 if(!value||typeof value!=='object'||Array.isArray(value))return value;
 const answers={...value as Record<string,unknown>};
 for(const rule of rules)if(conditions[rule.field]===rule.naWhen)
  answers[String(rule.questionId)]={kind:'na',score:null,comment:'',reason:''};
 return answers;
}

export const MEGA_QUALITY_SCALE = [
 [5,'Conforme et complet'],[4,'Conforme avec un détail mineur'],[3,'Partiellement conforme'],
 [2,'Insuffisant'],[1,'Très insuffisant'],[0,'Non réalisé ou non conforme'],
] as const;

export type QualityScoreRow = { id:string; activity_name:string; agent_name:string; agent_centre?:string|null; sale_reference:string; score_percent:number };
export function aggregateQualityScores<T extends QualityScoreRow>(rows:T[]) {
  const key=(value:string)=>value.trim().toLocaleLowerCase('fr-FR');
  const saleKey=(row:QualityScoreRow)=>`${key(row.activity_name)}::${key(row.sale_reference)}`;
  const agentKey=(row:QualityScoreRow)=>`${key(row.agent_centre||'')}::${key(row.agent_name)}`;
  const sums=new Map<string,{sum:number;count:number}>();
  for(const row of rows){const k=saleKey(row),v=sums.get(k)||{sum:0,count:0};v.sum+=Number(row.score_percent);v.count++;sums.set(k,v);}
  const saleScores=new Map([...sums].map(([k,v])=>[k,v.sum/v.count]));
  const agentSales=new Map<string,{label:string;centre:string;sales:Map<string,number>}>();
  for(const row of rows){const agent=agentKey(row),sale=saleKey(row),entry=agentSales.get(agent)||{label:row.agent_name.trim(),centre:row.agent_centre||'',sales:new Map<string,number>()};entry.sales.set(sale,saleScores.get(sale)||0);agentSales.set(agent,entry);}
  const agentScores=new Map([...agentSales].map(([agent,entry])=>[agent,[...entry.sales.values()].reduce((sum,value)=>sum+value,0)/entry.sales.size]));
  return {
    saleCount:saleScores.size,
    averageSaleScore:saleScores.size?[...saleScores.values()].reduce((sum,value)=>sum+value,0)/saleScores.size:null,
    averageAgentScore:agentScores.size?[...agentScores.values()].reduce((sum,value)=>sum+value,0)/agentScores.size:null,
    scoresFor:(row:T)=>({sale:saleScores.get(saleKey(row))??null,agent:agentScores.get(agentKey(row))??null}),
    agentSummaries:[...agentSales.values()].map(({label,centre,sales})=>({agent:label,centre,sales:sales.size,score:[...sales.values()].reduce((sum,value)=>sum+value,0)/sales.size})).sort((a,b)=>b.score-a.score),
  };
}

export function calculateQuality(answers:Record<string,QualityAnswer>,questions:readonly QualityQuestion[]=MEGA_QUALITY_QUESTIONS) {
 const applicable=questions.filter(q=>answers[String(q.id)]?.kind!=="na");
 const sum=applicable.reduce((total,q)=>total+(answers[String(q.id)]?.score??0),0);
 const percentage=applicable.length?(sum/(5*applicable.length))*100:null;
 const status:QualityStatus|null=percentage===null?null:percentage>=90?"Conforme":percentage>=75?"À consolider":"Insuffisant";
 return {score_sum:sum,applicable_count:applicable.length,score_percent:percentage,status,grave_faults:[]};
}

export function validateQualityAnswers(value:unknown,questions:readonly QualityQuestion[]=MEGA_QUALITY_QUESTIONS,naQuestionIds:readonly number[]=[14,25]):value is Record<string,QualityAnswer> {
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const answers=value as Record<string,QualityAnswer>;
 for(const q of questions){
  const a=answers[String(q.id)];
  if(!a||typeof a!=="object"||Array.isArray(a)||typeof a.comment!=="string"||typeof a.reason!=="string")return false;
  if(a.kind==="na"){
   if(!naQuestionIds.includes(q.id)||a.score!==null||(![14,25].includes(q.id)&&!a.reason.trim()))return false;
  }else if(a.kind!=="score"||!Number.isInteger(a.score)||a.score!<0||a.score!>5)return false;
 }
 return Object.keys(answers).every(key=>questions.some(q=>String(q.id)===key));
}
