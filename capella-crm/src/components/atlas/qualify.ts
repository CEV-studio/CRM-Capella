'use server';
import {createClient} from '@/lib/supabase/server';
import {requireProfile} from '@/lib/auth';
import {hasAnyPermission} from '@/lib/permissions';
import {revalidatePath} from 'next/cache';
export async function qualify(fields:Record<string,FormDataEntryValue>){
 // These short forms contain no files. Keep the action on the JSON path.
 const text=(k:string)=>typeof fields?.[k]==='string'?fields[k].trim():'';
 const id=text('id'),mode=text('mode'),reason=text('reason'),next=text('next'),date=text('date');
 const updated=text('updated');
 const conflict='Cette fiche a changé ou n’est plus disponible. Actualisez la page.';
 if(!id||!updated)return conflict;
 if(!['Note','Rappels','NRP','Demande de facture','DDF trop éloignée','KO'].includes(mode))return 'Action inconnue.';
 if(['Note','KO'].includes(mode)&&!reason)return 'Merci de préciser le motif ou la note.';
 if(!['Note','KO'].includes(mode)&&(!next||!date))return 'Précisez la prochaine action et sa date.';
 const db=await createClient();
 // Only anticipate the read under the caller's row policies. Never expose
 // its result or attempt a change until the session and role are verified.
 const [user,old]=await Promise.all([
  requireProfile(),
  mode==='Note'?db.from('prospects').select('notes').eq('id',id).eq('updated_at',updated)
   .is('deleted_at',null).is('entered_conversion_at',null).maybeSingle():null
 ]);
 if(user.must_change_password||!hasAnyPermission(user,['administration','crm']))return 'Accès refusé.';
 let notes=reason;
 if(old){
  if(old.error)return 'Lecture des notes impossible. Réessayez.';
  if(!old.data)return conflict;
  notes=[reason,old.data.notes].filter(Boolean).join('\n');
 }
 const patch=mode==='Note'?{notes}:mode==='KO'?{ko_reason:reason,stage:mode,next_action:null,next_action_date:null}:{stage:mode,next_action:next,next_action_date:date};
 // Check the revision and eligibility in the write itself, even after reading notes.
 const result=await db.from('prospects').update(patch).eq('id',id).eq('updated_at',updated)
  .is('deleted_at',null).is('entered_conversion_at',null).select('id,updated_at').maybeSingle();
 if(result.error)return 'Modification non enregistrée. Vérifiez la fiche et vos droits.';
 if(!result.data)return conflict;
 // A note cannot change a queue's membership or ranking. Return its confirmed
 // revision first. The client refreshes the list once in the background.
 if(mode==='Note')return {updated:result.data.updated_at,preview:notes.split('\n',1)[0]};
 revalidatePath('/prospection');revalidatePath('/journee');return '';
}
