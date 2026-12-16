'use client';

import {useEffect} from 'react';

export default function PageError({error,reset}:{error: Error & {digest?:string};reset:()=>void}){
  useEffect(()=>{
    console.error('Atlas',process.env.NEXT_PUBLIC_ATLAS_VERSION,location.pathname,error.digest||error.name);
  },[error]);
  return <main className="wrap">
    <section className="panel" role="alert" style={{padding:28,maxWidth:650,margin:'32px auto'}}>
      <h1>Cette page n’a pas pu se charger</h1>
      <p>Réessaie ou recharge la version en ligne. Si tu venais d’enregistrer, vérifie le dossier avant de recommencer.</p>
      <div className="row" style={{marginBlock:18,flexWrap:'wrap'}}>
        <button className="primary" onClick={()=>reset()}>Réessayer</button>
        <button className="secondary" onClick={()=>window.location.reload()}>Recharger la page</button>
        <a className="textLink" href="/">Mes applications</a>
      </div>
      <small>Atlas · version {process.env.NEXT_PUBLIC_ATLAS_VERSION}{error.digest?' · Référence '+error.digest:''}</small>
    </section>
  </main>;
}
