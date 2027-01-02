import {useState,type ReactNode} from 'react';

// Slice before building cards. Counters and searches always use the complete list.
export function SalesList<T>({items,children,size=20}:{
 items:readonly T[]; children:(item:T)=>ReactNode; size?:number
}) {
 const [limit,setLimit]=useState(size);
 return <>
  {items.slice(0,limit).map(children)}
  {items.length>limit&&<button type="button" className="secondary"
   style={{display:'flex',margin:'12px auto'}}
   onClick={()=>setLimit(n=>n+size)}>
   Afficher la suite · {limit} sur {items.length}
  </button>}
 </>;
}
