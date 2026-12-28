import {createAdminClient} from '@/lib/supabase/admin';
import {recoverAcdNotifications} from '@/lib/partners/notifications';
import {drainTerrain} from '@/lib/terrain-delivery';
import {uuid} from '@/lib/terrain-mail';
export const maxDuration=60;

export async function POST(request:Request){
 const deny=()=>new Response(null,{status:403});
 if(process.env.VERCEL_ENV!=='production'||request.headers.has('cookie')||request.headers.get('x-atlas-worker')!=='delivery')return deny();
 const body=await request.json().catch(()=>null);
 if(typeof body?.ticket!=='string'||!uuid.test(body.ticket))return deny();
 const {data,error}=await createAdminClient().rpc('atlas_claim_wakeup',{p_ticket:body.ticket});
 if(error||data!==true)return deny();
 // A probe exercises the real transport without waking either mail path.
 if(body.probe===true)return new Response(null,{status:204});
 await Promise.all([recoverAcdNotifications(),drainTerrain(Date.now()+30000)]);
 return new Response(null,{status:204});
}
