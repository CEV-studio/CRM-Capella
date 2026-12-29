export type Followup={state:'review'|'new'|'waiting';revision:number;changed_at:string};
export type QuoteStep=Followup['state']|'shared';
export const quoteLabels:Record<QuoteStep,string>={
 new:'Demande de cotation',waiting:'Attente de cotation',review:'Envoi à vérifier',shared:'Comparatif transmis',
};
export const quoteTabs=[
 {step:'new',view:'cotations',title:'Demandes de cotation',action:'Demande fournisseur',hint:'Préparez la demande sur la plateforme fournisseur, puis confirmez son envoi ici.'},
 {step:'waiting',view:'attente-cotation',title:'Attente de cotation',action:'Comparatif à déposer',hint:'Ces demandes ont été envoyées au fournisseur. Déposez le PDF dès réception pour le partager avec le commercial.'},
 {step:'review',view:'cotations-verifier',title:'À vérifier',action:'Classement',hint:'Vérifiez sur la plateforme fournisseur si la demande a déjà été envoyée avant de la classer.'},
 {step:'shared',view:'cotations-transmises',title:'PDF transmis',action:'Comparatif',hint:'Ces comparatifs sont accessibles au responsable du dossier dans Atlas.'},
] as const;
export const quoteView=(vue?:string|null)=>quoteTabs.find(tab=>tab.view===vue);
export const quoteHref=(step:QuoteStep)=>'/adv?vue='+quoteTabs.find(tab=>tab.step===step)!.view;
export function quoteStep(pdf:unknown,tracking?:Followup|null):QuoteStep{
 return pdf?'shared':tracking?.state||'new';
}
