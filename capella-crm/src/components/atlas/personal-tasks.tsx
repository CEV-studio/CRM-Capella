'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {CalendarDays,Check,CheckCheck,ChevronLeft,ChevronRight,CircleCheck,ListChecks,LockKeyhole,Pencil,Plus,Trash2,X} from 'lucide-react';
import type {PersonalTask} from '@/lib/domain/database.types';

type Task=Pick<PersonalTask,'id'|'title'|'due_on'|'done'|'revision'>;
type List={items:Task[];count:number;pages:number};
type Change={action:'add';id:string;title:string;due_on:string|null}
  |({id:string;revision:number}&({action:'check';done:boolean}|{action:'edit';title:string;due_on:string|null}|{action:'remove'}));

function parisDay(){
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date());
}
function deadline(day:string,today:string){
  if(day===today)return 'Aujourd’hui';
  const date=new Date(day+'T12:00Z');
  if(+date-Date.parse(today+'T12:00Z')===86400000)return 'Demain';
  const label=date.toLocaleDateString('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short',year:day.slice(0,4)!==today.slice(0,4)?'numeric':undefined});
  return day<today?'En retard · '+label:label;
}

async function request(owner:string,path:string,change?:Change,signal?:AbortSignal){
  const res=await fetch('/api/taches'+path,{
    method:change?'POST':'GET',cache:'no-store',redirect:'error',signal,
    headers:{'x-atlas-account':owner,...(change?{'content-type':'application/json'}:{})},
    body:change?JSON.stringify(change):undefined
  });
  const result=await res.json();
  if(!res.ok)throw Object.assign(new Error(result.error),{status:res.status});
  return result;
}

export function PersonalTasks({owner}:{owner:string}){
  const [open,setOpen]=useState(false);
  const [count,setCount]=useState<number>();
  useEffect(()=>{
    if(open)return;
    const controller=new AbortController();
    const update=()=>request(owner,'?total=1',undefined,controller.signal)
      .then(data=>{if(!controller.signal.aborted)setCount(data.count);})
      .catch(()=>{if(!controller.signal.aborted)setCount(undefined);});
    void update();
    window.addEventListener('focus',update);
    return ()=>{controller.abort();window.removeEventListener('focus',update);};
  },[open,owner]);
  return <>
    <button className="taskLauncher" title="Mes tâches" aria-label="Mes tâches" aria-haspopup="dialog"
      aria-expanded={open} onClick={()=>setOpen(true)}>
      <ListChecks size={19}/><span>Mes tâches</span>
      {!!count&&<b aria-hidden>{count>99?'99+':count}</b>}
    </button>
    {open&&<TaskPanel owner={owner} close={()=>setOpen(false)} onCount={setCount}/>}
  </>;
}

function TaskPanel({owner,close,onCount}:{owner:string;close:()=>void;onCount:(n:number)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [done,setDone]=useState(false);
  const [page,setPage]=useState(1);
  const [data,setData]=useState<List>();
  const [today,setToday]=useState(parisDay);
  const [edit,setEdit]=useState<Task>();
  const [remove,setRemove]=useState<string>();
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState('');
  const [message,setMessage]=useState('');
  const [version,reload]=useState(0);
  const submitting=useRef(false);
  const refresh=useCallback(()=>reload(v=>v+1),[]);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    const focus=()=>{setToday(parisDay());if(!submitting.current)refresh();};
    window.addEventListener('focus',focus);
    window.addEventListener('online',focus);
    return ()=>{el.close();window.removeEventListener('focus',focus);window.removeEventListener('online',focus);};
  },[refresh]);
  useEffect(()=>{
    const ctrl=new AbortController();
    request(owner,'?done='+(done?'1':'0')+'&page='+page,undefined,ctrl.signal).then(result=>{
      if(ctrl.signal.aborted)return;
      if(page>1&&(result.restart||!result.items.length)){setPage(1);return;}
      if(!result.items)throw Error();
      setData(result);
      if(!done)onCount(result.count);
      setFailure('');
    }).catch(()=>{
      if(ctrl.signal.aborted)return;
      setFailure('Impossible de charger votre liste. Vérifiez la connexion.');
      setData(undefined);
    });
    return ()=>ctrl.abort();
  },[owner,done,page,version,onCount]);

  function switchList(completed:boolean,n=1){
    setDone(completed);setPage(n);setEdit(undefined);setRemove(undefined);
    setData(undefined);setMessage('');setFailure('');refresh();
  }
  async function save(change:Change){
    if(submitting.current)return false;
    submitting.current=true;
    setBusy(true);setMessage('');
    try{
      const {item}=await request(owner,'',change);
      setEdit(undefined);setRemove(undefined);
      if(change.action==='add'){
        setDone(false);setPage(1);setMessage('Tâche ajoutée.');
      }else if(change.action==='check'){
        setMessage(change.done?'Tâche terminée.':'Tâche rouverte.');
      }else setMessage(change.action==='remove'?'Tâche supprimée.':'Tâche modifiée.');
      if(change.action==='add')setData(undefined);
      else setData(old=>old&&({...old,items:change.action==='edit'
        ?old.items.map(task=>task.id===item.id?item:task)
        :old.items.filter(task=>task.id!==item.id)}));
      refresh();
      return true;
    }catch(error){
      const status=error instanceof Error&&'status' in error?error.status:0;
      if(status===409){setEdit(undefined);setRemove(undefined);refresh();}
      setMessage(status&&error instanceof Error?error.message:'Enregistrement impossible. Vérifiez la connexion et réessayez.');
      return false;
    }finally{
      submitting.current=false;
      setBusy(false);
    }
  }
  return <dialog ref={dialog} className="personalSheet" aria-labelledby="personal-title"
    onCancel={e=>{e.preventDefault();if(!busy)close();}}
    onClick={e=>{if(!busy&&e.target===e.currentTarget&&e.clientX<e.currentTarget.getBoundingClientRect().left)close();}}>
    <div className="personalTop">
      <div className="taskMark"><ListChecks size={24}/></div>
      <div><h2 id="personal-title">Mes tâches</h2><p><LockKeyhole size={12}/>Visible uniquement par vous</p></div>
      <button className="taskIcon" aria-label="Fermer les tâches" disabled={busy} onClick={close}><X size={20}/></button>
    </div>
    <TaskEditor disabled={busy||!!edit} save={save}/>
    <div className="taskTabs">
      {[false,true].map(value=><button key={String(value)} aria-pressed={done===value}
        disabled={busy||!!edit} onClick={()=>{if(done!==value)switchList(value);}}>
        {value?<CheckCheck size={17}/>:<ListChecks size={17}/>}{value?'Terminées':'À faire'}
        {done===value&&data&&<b>{data.count}</b>}
      </button>)}
    </div>
    <div className="taskFeedback" aria-live="polite">{message}</div>
    <div className="taskScroll" aria-busy={busy}>
      {failure?<div role="alert" className="taskBlank">{failure}<button className="secondary" onClick={refresh}>Réessayer</button></div>:
       !data?<p className="taskBlank" role="status">Chargement…</p>:
       !data.items.length?<div className="taskBlank"><CircleCheck size={32}/><strong>{done?'Aucune tâche terminée':'Vous êtes à jour'}</strong>
         <span>{done?'Vos tâches cochées apparaîtront ici.':'Ajoutez une tâche ci-dessus pour la retrouver ici.'}</span></div>:
       <ul>{data.items.map(task=>{
         const ids={id:task.id,revision:task.revision};
         return <li key={task.id}>
           {edit?.id===task.id?<TaskEditor task={edit} disabled={busy} save={save} cancel={()=>setEdit(undefined)}/>:
           <>
             <div className="taskRow">
               <button type="button" className="taskCheck" role="checkbox" aria-checked={task.done}
                 aria-label={task.title} title={task.done?'Remettre à faire':'Terminer'} disabled={busy||!!edit}
                 onClick={()=>save({...ids,action:'check',done:!task.done})}>
                 <span>{task.done&&<Check size={15}/>}</span>
               </button>
               <div className="taskCaption">
                 <span>{task.title}</span>
                 {task.due_on&&!task.done&&<time dateTime={task.due_on} className={task.due_on<today?'late':task.due_on===today?'due':''}>
                    <CalendarDays size={13}/>{deadline(task.due_on,today)}</time>}
               </div>
               <button className="taskIcon" title="Modifier" aria-label={'Modifier '+task.title} disabled={busy||!!edit}
                 onClick={()=>{setEdit(task);setRemove(undefined);setMessage('');}}><Pencil size={16}/></button>
               <button className="taskIcon danger" title="Supprimer" aria-label={'Supprimer '+task.title} disabled={busy||!!edit}
                 onClick={()=>setRemove(task.id)}><Trash2 size={16}/></button>
             </div>
             {remove===task.id&&<div className="taskConfirm">Supprimer cette tâche ?
               <button disabled={busy} onClick={()=>setRemove(undefined)}>Annuler</button>
               <button disabled={busy} onClick={()=>save({...ids,action:'remove'})}>Supprimer</button></div>}
           </>}
         </li>;
       })}</ul>}
      {data&&data.pages>1&&<div className="taskPages">
        <button aria-label="Page précédente" disabled={busy||!!edit||page<=1} onClick={()=>switchList(done,page-1)}><ChevronLeft size={18}/></button>
        {page} / {data.pages}
        <button aria-label="Page suivante" disabled={busy||!!edit||page>=data.pages} onClick={()=>switchList(done,page+1)}><ChevronRight size={18}/></button>
      </div>}
    </div>
  </dialog>;
}

function TaskEditor({task,save,cancel,disabled}:{
  task?:Task;save:(change:Change)=>Promise<boolean>;cancel?:()=>void;disabled:boolean;
}){
  const [title,setTitle]=useState(task?.title??'');
  const [due,setDue]=useState(task?.due_on??'');
  const input=useRef<HTMLInputElement>(null);
  const retry=useRef<{key:string;id:string}|null>(null);
  useEffect(()=>{if(task)input.current?.focus();},[task]);
  async function submit(event:FormEvent){
    event.preventDefault();
    if(disabled||!title.trim())return;
    const values={title:title.trim(),due_on:due||null};
    if(task){
      await save({action:'edit',id:task.id,revision:task.revision,...values});
    }else{
      const key=JSON.stringify(values);
      if(retry.current?.key!==key)retry.current={key,id:crypto.randomUUID()};
      if(await save({action:'add',id:retry.current.id,...values})){
        retry.current=null;
        setTitle('');setDue('');
        requestAnimationFrame(()=>input.current?.focus());
      }
    }
  }
  return <form className="taskEditor" onSubmit={submit}>
    <input type="text" ref={input} aria-label={task?'Modifier la tâche':'Nouvelle tâche'} value={title}
      placeholder="Ajouter une tâche…" autoComplete="off" disabled={disabled} onChange={e=>setTitle(e.target.value)} maxLength={200} required/>
    <div className="taskOptions">
      <label className="taskCalendar">
        <CalendarDays size={15}/>{due?due.split('-').reverse().join('/'):'Échéance'}
        <input type="date" min="0001-01-01" max="9999-12-31" aria-label="Échéance facultative" value={due}
          disabled={disabled} onChange={e=>setDue(e.target.value)}
          onClick={e=>{try{e.currentTarget.showPicker?.();}catch{/* Native picker fallback. */}}}/>
      </label>
      {due&&<button type="button" className="clearDate" aria-label="Enlever la date" disabled={disabled} onClick={()=>setDue('')}><X size={15}/></button>}
      <span className="taskSpacer"/>
      {task&&<button type="button" disabled={disabled} onClick={cancel}>Annuler</button>}
      <button className="taskSave" type="submit" disabled={disabled||!title.trim()}>
        {task?<Check size={16}/>:<Plus size={16}/>}{task?'Enregistrer':'Ajouter'}
      </button>
    </div>
  </form>;
}
