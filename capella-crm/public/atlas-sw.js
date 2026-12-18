// Network only for all application, identity and document requests.
// Never cache authenticated HTML, Supabase responses or Server Actions.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.mode!=='navigate'||req.method!=='GET'||new URL(req.url).origin!==self.location.origin)return;
 event.respondWith(fetch(req).catch(()=>new Response(
  '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Atlas · Hors connexion</title><body style="font:1rem system-ui;background:#f4f8fc;color:#122645;padding:14vh 8vw"><h1>Atlas</h1><h2>Connexion interrompue</h2><p>Vos dossiers nécessitent une connexion. Réessayez dès que le réseau est disponible.</p><button style="background:#122645;color:white;border:0;border-radius:12px;padding:14px 22px" onclick="location.reload()">Réessayer</button></body></html>',
  {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
self.addEventListener('push',event=>event.waitUntil(self.registration.showNotification('Atlas · Capella Energy',{
 body:'Une nouvelle notification vous attend dans le CRM.',icon:'/atlas/icon-192.png',tag:'atlas'
})));
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil(self.clients.openWindow('/notifications'));
});
