import {scheduleNotifications} from '@/lib/partners/notifications';
import { hasPermission } from '@/lib/permissions';
import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

type MeterInput = { energy_type?:unknown; identifier?:unknown; contract_expiry?:unknown; address?:unknown; postal_code?:unknown; city?:unknown };
const clean = (value:unknown) => String(value ?? "").trim();

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}){
  await requireProfile();
  const {id}=await params;
  const db=await createClient();
  const {data:prospect}=await db.from("prospects").select("id,raison_sociale,siren,prenom,nom,mail,tel_mobile,tel_fixe,pdl,pce,code_postal,entreprise_id").eq("id",id).is("deleted_at",null).maybeSingle();
  if(!prospect)return NextResponse.json({error:"Prospect introuvable."},{status:404});
  const [{data:company},{data:meters}]=await Promise.all([
    prospect.entreprise_id?db.from("entreprises").select("adresse,code_postal,ville").eq("id",prospect.entreprise_id).maybeSingle():Promise.resolve({data:null}),
    prospect.entreprise_id?db.from("prospect_compteurs").select("type_energie,numero,siret,date_echeance,adresse,code_postal,ville").eq("entreprise_id",prospect.entreprise_id).is("archived_at",null).order("created_at"):Promise.resolve({data:[]}),
  ]);
  return NextResponse.json({id:prospect.id,raison_sociale:prospect.raison_sociale,siren:prospect.siren,siret:(meters??[]).find(meter=>meter.siret)?.siret??null,company_address:company?.adresse??null,company_postal_code:company?.code_postal??prospect.code_postal,company_city:company?.ville??null,prenom:prospect.prenom,nom:prospect.nom,mail:prospect.mail,telephone:prospect.tel_mobile||prospect.tel_fixe,pdl:prospect.pdl,pce:prospect.pce,meters:(meters??[]).map(meter=>({type_energie:meter.type_energie,numero:meter.numero,date_echeance:meter.date_echeance,adresse:meter.adresse,code_postal:meter.code_postal,ville:meter.ville}))});
}

export async function POST(request:Request,{ params }:{ params:Promise<{id:string}> }) {
  const profile = await requireProfile();
  const { id } = await params;
  const body = await request.json().catch(() => ({})) as Record<string,unknown> & { meters?:MeterInput[] };
  const supabase = await createClient();
  const { data:prospect } = await supabase.from("prospects").select("id, stage, assigned_to, entreprise_id, siren").eq("id",id).is("deleted_at",null).maybeSingle();
  if (!prospect) return NextResponse.json({error:"Prospect introuvable."},{status:404});
  if (!hasPermission(profile,'administration') && prospect.assigned_to !== profile.id) return NextResponse.json({error:"Cette fiche ne t’est pas attribuée."},{status:403});

  const siret=clean(body.siret).replace(/\s/g,"");
  if(!/^\d{14}$/.test(siret))return NextResponse.json({error:"Le SIRET est obligatoire et doit contenir exactement 14 chiffres."},{status:400});
  const siren=clean(body.siren).replace(/\s/g,"")||siret.slice(0,9);
  const recordedSiren=clean(prospect.siren).replace(/\s/g,"");
  if(/^\d{9}$/.test(recordedSiren)&&!siret.startsWith(recordedSiren))return NextResponse.json({error:"Le SIRET ne correspond pas au SIREN de cette fiche. Vérifiez l’entreprise."},{status:400});
  const required:[string,string][]=[["raison sociale",clean(body.raison_sociale)],["adresse du siège",clean(body.company_address)],["code postal du siège",clean(body.company_postal_code)],["ville du siège",clean(body.company_city)],["prénom du signataire",clean(body.signatory_first_name)],["nom du signataire",clean(body.signatory_last_name)],["e-mail du signataire",clean(body.signatory_email)],["téléphone du signataire",clean(body.signatory_phone)],["fonction du signataire",clean(body.signatory_role)]];
  const missing=required.filter(([,value])=>!value).map(([label])=>label);
  if (missing.length) return NextResponse.json({error:`Champs manquants : ${missing.join(", ")}.`},{status:400});
  if (!/^\d{9}$/.test(siren)) return NextResponse.json({error:"Le SIREN doit contenir 9 chiffres."},{status:400});
  if (!siret.startsWith(siren)) return NextResponse.json({error:"Le SIRET doit contenir 14 chiffres et commencer par le SIREN."},{status:400});
  if (!/^\d{5}$/.test(clean(body.company_postal_code))) return NextResponse.json({error:"Le code postal du siège doit contenir 5 chiffres."},{status:400});
  if (!["representant_legal","mandataire"].includes(clean(body.signatory_capacity))) return NextResponse.json({error:"Qualité du signataire invalide."},{status:400});

  if(body.meters&&Array.isArray(body.meters)&&body.meters.some(m=>!m||typeof m!=='object'))return NextResponse.json({error:"Compteur invalide."},{status:400});
  const meters=(Array.isArray(body.meters)?body.meters:[]).map((meter,index)=>({ position:index, energy_type:clean(meter.energy_type), identifier:clean(meter.identifier).replace(/\s/g,""), contract_expiry:clean(meter.contract_expiry), address:clean(meter.address), postal_code:clean(meter.postal_code), city:clean(meter.city) }));
  if (!meters.length) return NextResponse.json({error:"Ajoute au moins un PDL ou un PCE."},{status:400});
  const invalid=meters.find((meter)=>!["electricite","gaz"].includes(meter.energy_type)||!/^\d{14}$/.test(meter.identifier)||!/^\d{4}-\d{2}-\d{2}$/.test(meter.contract_expiry)||!meter.address||!/^\d{5}$/.test(meter.postal_code)||!meter.city);
  if (invalid) return NextResponse.json({error:"Chaque compteur doit avoir une énergie, un PDL/PCE de 14 chiffres, une échéance et une adresse complète."},{status:400});

  const submissionKey=clean(body.submission_key)||crypto.randomUUID();
  const { data:requestId,error }=await supabase.rpc("atlas_request_acd",{
    p_id:id,p_key:submissionKey,p_data:{
      raison_sociale:clean(body.raison_sociale),siren,siret,meters,
      company_address:clean(body.company_address),company_postal_code:clean(body.company_postal_code),
      company_city:clean(body.company_city),signatory_first_name:clean(body.signatory_first_name),
      signatory_last_name:clean(body.signatory_last_name),signatory_email:clean(body.signatory_email),
      signatory_phone:clean(body.signatory_phone),signatory_capacity:clean(body.signatory_capacity),
      signatory_role:clean(body.signatory_role),notes:clean(body.notes)||null,
    }
  });
  if(error?.code==="23505")return NextResponse.json({error:"Une demande ou un compteur existe déjà. Vérifiez le suivi ACD."},{status:409});
  if(error?.code==="42501")return NextResponse.json({error:"Accès refusé pour cette fiche."},{status:403});
  if(error||!requestId)return NextResponse.json({error:"Demande non enregistrée. Vérifiez les informations, les échéances et les éventuels doublons de compteurs."},{status:400});
  scheduleNotifications(profile,'acd');
  return NextResponse.json({ok:true,id:requestId});
}
