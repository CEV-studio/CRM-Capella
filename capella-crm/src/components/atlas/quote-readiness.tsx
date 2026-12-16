type Inputs = {
  acd: {status?:string;siret?:string|null;signatory_first_name?:string|null;signatory_last_name?:string|null}|null;
  contact: {nom?:string|null;prenom?:string|null;date_fin_contrat?:string|null};
  attachments: {type:string}[];
  contracts: {date_debut?:string|null;date_fin?:string|null;statut?:string}[];
  meters: {date_echeance?:string|null;siret?:string|null}[];
};

export function QuoteReadiness({acd,contact,attachments,contracts,meters}:Inputs) {
  const valid=contracts.filter(c=>c.statut!=='annule');
  const missing=[
    !(contact.nom?.trim()||acd?.signatory_last_name?.trim())&&'nom',
    !(contact.prenom?.trim()||acd?.signatory_first_name?.trim())&&'prénom',
    ![acd?.siret,...meters.map(m=>m.siret)].some(n=>n?.replace(/\D/g,'').length===14)&&'SIRET',
    !valid.some(c=>c.date_debut)&&'début du contrat',
    !(contact.date_fin_contrat||valid.some(c=>c.date_fin)||meters.some(m=>m.date_echeance))&&'fin du contrat',
    !attachments.some(p=>p.type==='Facture')&&'facture',
    acd?.status!=='terminee'&&'ACD signée',
  ].filter(Boolean);
  return <div className="mb-3 text-sm" role="status">{missing.length
    ? <><b>À compléter sur la fiche</b><p>{missing.join(' · ')}</p></>
    : <p>Identité, dates du contrat, facture et ACD signée renseignées.</p>}</div>;
}
