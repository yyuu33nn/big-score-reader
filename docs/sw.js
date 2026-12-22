// Offline cache. VERSION is filled in by build.py from the page's contents.
const VERSION='score-fad30dffb3ae',CDN='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const FILES=['./','index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png',CDN+'pdf.min.js',CDN+'pdf.worker.min.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES.map(u=>new Request(u,{cache:'reload',mode:'cors',credentials:'omit'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n!==VERSION&&n.startsWith('score-')).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
// Cache first: the app opens at once and never waits for the network. A new version is used the next time it opens.
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  e.respondWith(caches.open(VERSION).then(c=>c.match(e.request.mode==='navigate'?'index.html':e.request.url,{ignoreSearch:true,ignoreVary:true})).then(r=>r||fetch(e.request)));
});
