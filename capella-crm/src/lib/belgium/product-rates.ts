export function amountInCents(value:unknown) {
 const match=/^(\d{1,8})(?:[,.](\d{1,2}))?$/.exec(String(value??'').trim());
 if(!match)return null;
 const cents=Number(match[1])*100+Number((match[2]||'').padEnd(2,'0'));
 return cents<=2147483647?cents:null;
}
export function splitCommission(rawGross:unknown,rawCentre:unknown){
 const gross=amountInCents(rawGross),centre=amountInCents(rawCentre);
 if(gross===null||centre===null||centre>gross)return null;
 return {gross,centre,capella:gross-centre};
}

type Rate={gross_cents:number;centre_cents:number};
type Report=Rate&{status_class:string;payment:string;effect_date:string|null};

// La prime de domiciliation complète reste distincte du bonus de fidélité à trois mois.
export function megaForecast(next:Report, previous:Report|undefined, rate:Rate|null):Rate {
 const base=(row:Report)=>(row.payment||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes('complete');
 if(next.status_class!=='Effectif'||!rate)return {gross_cents:next.gross_cents,centre_cents:next.centre_cents};
 if(previous?.status_class==='Effectif'){
  const delta=Number(base(next))-Number(base(previous));
  if(delta>=0||previous.gross_cents>=1000&&previous.centre_cents>=500)
   return {gross_cents:previous.gross_cents+1000*delta,centre_cents:previous.centre_cents+500*delta};
 }
 if(previous?.effect_date||!rate)return {gross_cents:next.gross_cents,centre_cents:next.centre_cents};
 const bonus=base(next)?1:0;
 return {gross_cents:rate.gross_cents+1000*bonus,centre_cents:rate.centre_cents+500*bonus};
}
