// Online-only dashboard: never cache authenticated pages, API responses or tokens.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET'||event.request.mode!=='navigate')return;
 event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Soul Analytics · Offline</title><style>body{margin:0;padding:32px;background:#090b12;color:#f7f8fd;font:16px system-ui;display:grid;place-items:center;min-height:80vh}main{max-width:360px}p{color:#a2abbb;line-height:1.6}button{padding:14px 20px;border:0;border-radius:10px;background:#a9daff;color:#101624;font:inherit}</style><main><h1>You’re offline</h1><p>Connect to the internet to open your Soul Analytics dashboard.</p><button onclick="location.reload()">Try again</button></main></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
