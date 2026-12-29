export type TeamBucket='lead'|'acd'|'ready'|'quote'|'waiting'|'review'|'shared'|'contract'|'signed'|'ko';
export type TeamOverview={
 totals:Record<'all'|'crm'|'terrain'|'apporteur',number>;
 owner_totals:Record<'all'|'crm'|'terrain'|'apporteur',number>;
 people:{id:string;full_name:string;total:number;active:number;leads:number;acds:number;quotes:number;waiting:number;review:number;shared:number;contracts:number;signed:number;lost:number}[];
 count:number;
 rows:{
  id:string;deal:string|null;lead:string|null;partner:string|null;channel:'crm'|'terrain'|'apporteur';
  person:string;company:string;ref:string|null;stage:string;acd_status:string|null;acd:string|null;
  changed:string;due:string|null;bucket:TeamBucket;
 }[];
};
