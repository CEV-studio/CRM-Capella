/** Next peut exposer localhost dans request.url derrière un proxy. Comparer à l’hôte HTTP réel. */
export function ovhOrigin(request:Request) {
  const origin=request.headers.get("origin");
  if(!origin)return null;
  try {
    const url=new URL(origin);
    const local=["localhost","127.0.0.1","[::1]"].includes(url.hostname);
    if(url.origin!==origin || url.host!==request.headers.get("host") ||
       (url.protocol!=="https:" && !(local&&url.protocol==="http:")))return null;
    return url.origin;
  }catch{return null;}
}
