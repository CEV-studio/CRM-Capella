import {scheduleNotifications} from '@/lib/partners/notifications';
import {revalidatePath} from 'next/cache';
import {requireProfile} from '@/lib/auth';
import {companySearch} from '@/lib/company-search';
import {hasAnyPermission} from '@/lib/permissions';
import {createClient} from '@/lib/supabase/server';
import {ovhOrigin} from '@/lib/ovh-origin';

async function allowed(){
 return hasAnyPermission(await requireProfile(),['administration','terrain']);
}
const denied=()=>Response.json({error:'Accès Terrain requis.'},{status:403});

export async function GET(request:Request){
 if(!await allowed())return denied();
 return companySearch(request);
}

export async function POST(request:Request){
 if(!ovhOrigin(request))return denied();
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,['administration','terrain']))return denied();
 const input=await request.json().catch(()=>null);
 if(input?.action!=='submit'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.id)||
    !input.data||!Array.isArray(input.data.invoices)||!Array.isArray(input.data.meters))
  return Response.json({error:'Demande invalide.'},{status:400});
 const db=await createClient();
 const {data,error}=await db.rpc('terrain_submit',{p_id:input.id,p_data:input.data});
 if(error)return Response.json({error:error.code==='P0001'?error.message:'Vérifiez les informations, les dates et les factures.'},{status:400});
 scheduleNotifications(profile,'acd');
 for(const path of ['/prospection/terrain','/admin/acd','/adv'])revalidatePath(path);
 return Response.json({id:data});
}
