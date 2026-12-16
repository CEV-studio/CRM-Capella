'use server';
import {requireAccounting} from '@/lib/auth';
import {createClient} from '@/lib/supabase/server';
import {revalidatePath} from 'next/cache';

export async function setPayment(_:string,form:FormData){
 await requireAccounting();
 const db=await createClient();
 const {error}=await db.rpc('atlas_set_payment',{p_id:String(form.get('id')),p_status:String(form.get('status')),p_previous:String(form.get('previous'))});
 if(error)return 'Mise à jour impossible. Vérifiez le statut actuel.';
 revalidatePath('/commissions');
 return 'Statut enregistré.';
}
