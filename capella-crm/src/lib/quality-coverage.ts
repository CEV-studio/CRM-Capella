// Compare integer counts before rounding the displayed percentage.
export function qualityCoverage(total:number,checked:number){
 const target=Math.ceil(total/5);
 const missing=Math.max(0,target-checked);
 const delta=5*checked-total;
 const percent=total?100*checked/total:null;
 const formatted=percent===null?'—':percent.toLocaleString('fr-FR',{maximumFractionDigits:2})+' %';
 const label=total===0?'Aucune vente éligible':delta<0?'Sous les 20 %':delta===0?'20 % atteints':'Au-dessus de 20 %';
 const hint=missing?missing+(missing===1?' vente à contrôler':' ventes à contrôler')+' pour atteindre 20 %':total?'Objectif atteint':'';
 return {total,checked,target,missing,percent,formatted,label,hint};
}
