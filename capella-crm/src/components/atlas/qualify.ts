'use server';
import {createClient} from '@/lib/supabase/server';
import {requireProfile} from '@/lib/auth';
import {hasAnyPermission} from '@/lib/permissions';
import {revalidatePath} from 'next/cache';
export async function qualify(form:FormData){
 const user=await requireProfile();
 if(!hasAnyPermission(user,['administration','crm']))return 'Accès refusé.';
 const text=(k:string)=>String(form.get(k)||'').trim();
 const id=text('id'),mode=text('mode'),reason=text('reason'),next=text('next'),date=text('date');
 const db=await createClient();
 const old=await db.from('prospects').select('id,notes,updated_at').eq('id',id).is('deleted_at',null).is('entered_conversion_at',null).maybeSingle();
 if(!old.data||old.data.updated_at!==text('updated'))return 'Cette fiche a changé. Actualisez la page.';
 if(!['Note','Rappels','NRP','Demande de facture','DDF trop éloignée','KO'].includes(mode))return 'Action inconnue.';
 if(['Note','KO'].includes(mode)&&!reason)return 'Merci de préciser le motif ou la note.';
 if(!['Note','KO'].includes(mode)&&(!next||!date))return 'Précisez la prochaine action et sa date.';
 const patch=mode==='Note'?{notes:[reason,old.data.notes].filter(Boolean).join('\n')}:mode==='KO'?{ko_reason:reason,stage:mode,next_action:null,next_action_date:null}:{stage:mode,next_action:next,next_action_date:date};
 const result=await db.from('prospects').update(patch).eq('id',id).eq('updated_at',old.data.updated_at).select('id').maybeSingle();
 if(!result.data)return 'Modification non enregistrée. Vérifiez la fiche et vos droits.';
 revalidatePath('/prospection');revalidatePath('/journee');return '';
}
