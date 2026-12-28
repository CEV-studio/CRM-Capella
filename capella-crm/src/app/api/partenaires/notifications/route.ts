import {NextResponse} from 'next/server';
import {requireProfile} from '@/lib/auth';
import {createClient} from '@/lib/supabase/server';
export async function GET(){
 const profile=await requireProfile();const db=await createClient();
 const {count,error}=await db.from('crm_notifications').select('id',{count:'exact',head:true}).eq('recipient_id',profile.id).is('read_at',null);
 return NextResponse.json({count:count??0,error:error?'Notifications indisponibles':null});
}
export function POST(){return NextResponse.json({error:'Les relances globales sont désactivées.'},{status:410});}
