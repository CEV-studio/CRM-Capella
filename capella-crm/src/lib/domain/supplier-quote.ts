export type Followup={state:'review'|'new'|'waiting';revision:number;changed_at:string};
export type QuoteStep=Followup['state']|'shared';
export const quoteLabels:Record<QuoteStep,string>={
 new:'Nouvelle demande',waiting:'En attente du comparatif',review:'Envoi à vérifier',shared:'Comparatif transmis',
};
export function quoteStep(pdf:unknown,tracking?:Followup|null):QuoteStep{
 return pdf?'shared':tracking?.state||'new';
}
