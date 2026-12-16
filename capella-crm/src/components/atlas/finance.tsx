'use client';
import {FileClock,FileCheck2,ReceiptText,Wallet,FileUp} from 'lucide-react';
import {Heading,Stats,Grid,Panel} from './ops';
import {Jump,Art,dateFR,money} from './ui';
const euros=(n:number)=>money(n/100);
const link='/comptabilite/belgique?tab=';
export function Finance({summary:m,periods}:{summary:Record<string,number>;periods:{period:string;due:string;gross:number;received:number;validated:boolean;invoiced:boolean}[]}){
 return <main className="wrap">
 <Heading title="Comptabilité Belgique" sub="MEGA · Énergie résidentielle · Toutes périodes"><Jump to={link+'imports'} css="primary"><FileUp size={16}/>Importer un relevé</Jump></Heading>
 <Stats items={[[ 'Prévisionnel',euros(m.forecast),<FileClock size={20}/>,link+'contracts'],['Confirmé par MEGA',euros(m.confirmed),<FileCheck2 size={20}/>,link+'ledger'],['Dont facturé',euros(m.invoiced),<ReceiptText size={20}/>,link+'billing'],['Encaissé',euros(m.received),<Wallet size={20}/>,link+'billing']]}/>
 <div className="oWork"><Panel title="Calendrier fournisseur" action={<Jump to={link+'billing'} css="textLink">Facturation</Jump>}>
 <Grid heads={['Période','Appel prévu','État','Validé','Encaissé','']}>{periods.map(r=><tr key={r.period}><td>{new Date(r.period+'T12:00Z').toLocaleDateString('fr-FR',{month:'long',year:'numeric'})}</td><td>{dateFR(r.due)}</td><td><span className={'pill '+(r.invoiced?'mint':'blue')}>{!r.validated?'Prévision':!r.invoiced?'Validé':r.gross===r.received?'Encaissé':r.received?'Partiel':'Facturé'}</span></td><td>{r.validated?euros(r.gross):'—'}</td><td>{euros(r.received)}</td><td><Jump css="textLink" to={'/comptabilite/belgique?view=month&year='+r.period.slice(0,4)+'&month='+r.period.slice(5,7)}>Suivre</Jump></td></tr>)}</Grid>
 <p className="oHint">Une vente est validée dès son passage en effectif. Les inscriptions devenues effectives jusqu’au 14 du mois suivant inclus restent rattachées au mois d’inscription. Le relevé MEGA remplace la prévision.</p>
 <Jump to="/comptabilite/belgique?view=global" css="textLink">Détail par période et par centre</Jump></Panel>
 <div className="oStack"><section className="panel"><div className="beBadge"><Art name="wave"/><div><div className="eyebrow">Part Capella validée</div><h2>{euros(m.capella)}</h2><span>Avant reprises et charges</span></div></div><div className="oInfo"><div className="lineup">Part des centres <b>{euros(m.centre)}</b></div><div className="lineup">Facturé à encaisser <b>{euros(m.invoiced-m.received)}</b></div></div></section>
 <Panel title="Reprises et bonus"><div className="lineup">À récupérer des centres <b>{euros(m.recover)}</b></div><div className="lineup">À reverser à MEGA <b>{euros(m.repay)}</b></div><div className="lineup">Bonus à facturer <b>{euros(m.bonus)}</b></div><Jump css="textLink" to={link+'cycles'}>Ouvrir le suivi</Jump></Panel></div></div>
 </main>
}
