'use client';
import { useActionState, useRef } from 'react';
import { modifierCorbeilleProfil } from '@/app/(app)/admin/profils-supprimes/actions';
import type { ActionResult } from '@/lib/action-result';
import { ConfirmButton } from '@/components/confirm-button';

export function ProfilCorbeilleButton({id, nom, restaurer=false}:{id:string;nom:string;restaurer?:boolean}) {
 const [state,action,pending]=useActionState<ActionResult|null,FormData>(modifierCorbeilleProfil,null);
 const formRef=useRef<HTMLFormElement>(null);
 return <div><form ref={formRef} action={action}>
  <input type="hidden" name="id" value={id}/><input type="hidden" name="operation" value={restaurer?'restaurer':'supprimer'}/>
  <ConfirmButton message={restaurer?`Restaurer le profil de ${nom} ? Le compte restera désactivé.`:`Supprimer le profil de ${nom} ? Son compte sera désactivé et ses dossiers conservés.`} onConfirm={()=>formRef.current?.requestSubmit()} disabled={pending} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-navy-200 bg-white px-4 text-sm font-semibold text-navy-700 hover:border-navy-300 hover:bg-sky-capella-50 disabled:opacity-60">{pending?'…':restaurer?'Restaurer':'Supprimer le profil'}</ConfirmButton>
 </form>{state&&<p role={state.ok?'status':'alert'} className="mt-2 text-sm">{state.message}</p>}</div>;
}
