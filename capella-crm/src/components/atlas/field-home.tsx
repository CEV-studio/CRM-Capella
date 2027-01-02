'use client';
import {useState} from 'react';
import {SalesList} from './sales-list';
import {CalendarDays,FilePlus2,ArrowRight,MapPin,FileSignature,Files,FileCheck2,ArrowUpRight,ChevronRight,CheckCheck} from 'lucide-react';
import {Jump,Tile,Art,Empty,dateFR,money,stamp} from './ui';
type Task={id:string;name:string;next:string;date:string;url:string;stage:string;step:number};
export function FieldHome({counts,visits,deals,today,name,amount}:{counts:{active:number;due:number;late:number};visits:Task[];deals:Task[];today:string;name:string;amount:number}){
 const [tab,setTab]=useState(0);
 const tasks=[...visits,...deals.filter(d=>d.step>0&&d.step<4)].sort((a,b)=>a.date.localeCompare(b.date));
 const due=tasks.filter(d=>!d.date||d.date<=today);
 const sets=[due,tasks.filter(d=>d.date>today),due.filter(d=>d.date&&d.date<today)];
 const periods=[counts.due,counts.active-counts.due,counts.late];
 const totals=sets.map((list,i)=>periods[i]+list.filter(t=>t.step>0).length);
 return <main className="wrap"><section className="vista terrain"><Art name="map"/><div><div className="eyebrow row"><CalendarDays size={16}/> {stamp(today)}</div><h1>Bonjour, {name}.</h1><p>{totals[0]} actions au programme · {totals[2]} en retard</p><div className="row heroActions"><Jump to="/prospection/terrain?vue=lot" css="primary"><FilePlus2 size={16}/>Importer des contacts</Jump>{tasks[0]&&<Jump css="textLink" to={tasks[0].url}>Prochaine action <ArrowRight size={15}/></Jump>}</div></div></section>
 <div className="kpis">{[MapPin,FileSignature,Files,FileCheck2].map((Icon,n)=><Tile key={n} icon={Icon} color={['blue','purple','gold','mint'][n]} label={['Visites en cours','Suivi ACD','Cotations','Contrats'][n]} value={n===0?counts.active:tasks.filter(d=>d.step===n).length} to={['/prospection/terrain?vue=visites','/prospection/terrain?vue=acd','/prospection/terrain?vue=cotations','/prospection/terrain?vue=contrats'][n]}/>)}</div>
 <div className="fieldLayout"><section className="panel workList"><h2>Mes prochaines actions</h2><div className="prospectTabs">{['Aujourd’hui','À venir','En retard'].map((l,i)=><button key={i} className={tab===i?'selected':''} onClick={()=>setTab(i)}>{l}<small>{totals[i]}</small></button>)}</div>
 <SalesList key={tab} items={sets[tab]}>{t=><Jump to={t.url} css="fieldRow" key={t.id}><div className="row company"><Art name="mark" id={t.id}/><div>{t.name}<sub>{t.step?'Opportunité':'Visite'}</sub></div></div><div className="activity">{t.next}<sub className={t.date&&t.date<today?'late':''}>{t.date===today?'Aujourd’hui':dateFR(t.date)}</sub></div><span className="pill blue">{t.stage}</span><ChevronRight size={16}/></Jump>}</SalesList>
 {totals[tab]>sets[tab].length&&<Jump css="textLink" to={'/prospection/terrain?vue=visites&status='+['_due','_future','_late'][tab]}>Voir les {periods[tab]} visites de cette période →</Jump>}
 {!sets[tab].length&&<Empty>Aucune action sur cette période.</Empty>}</section>
 <div className="stack">
 <Jump to="/prospection/terrain?vue=opportunites" css="panel oppOverview"><span><b>Mes opportunités</b><sub>{deals.filter(d=>d.step>0&&d.step<4).length} en cours · {deals.length} au total</sub></span><ArrowUpRight size={18}/></Jump>
 <section className="panel fieldSide"><h3>Retours de l’ADV</h3>{deals.slice(0,3).map(d=><Jump key={d.id} to={d.url} css="event"><span className="metricIcon blue"><CheckCheck size={18}/></span><span>{d.stage}<sub>{d.name}</sub></span><ChevronRight size={15}/></Jump>)}<Jump to="/prospection/terrain?vue=retours" css="textLink">Tous les retours <ArrowRight size={15}/></Jump></section>
 <Jump to="/prospection/terrain?vue=commissions" css="panel cash"><div>Mes commissions<big>{money(amount)}</big><sub>{deals.filter(d=>d.step===4).length} contrats signés · montant projeté</sub></div><ArrowUpRight size={18}/></Jump></div></div>
 </main>
}
