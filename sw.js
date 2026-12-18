const CACHE="tavern-v42";
const FILES=["./","./index.html","./manifest.webmanifest","./icon.svg","./data/characters/eiren.json"];

self.addEventListener("install",event=>{
  event.waitUntil(
    caches.open(CACHE).then(cache=>cache.addAll(FILES))
  );
  self.skipWaiting();
});

self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith("tavern-")&&key!==CACHE).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch",event=>{
  if(event.request.method!=="GET") return;
  const url=new URL(event.request.url);
  const appShell=event.request.mode==="navigate"||url.pathname.endsWith("/index.html");
  if(appShell){
    event.respondWith((async()=>{
      try{
        const response=await fetch(event.request,{cache:"no-cache"});
        if(response.ok){
          const cache=await caches.open(CACHE);
          await cache.put(event.request,response.clone());
        }
        return response;
      }catch(error){
        const cache=await caches.open(CACHE);
        const cached=await cache.match(event.request);
        if(cached)return cached;
        throw error;
      }
    })());
    return;
  }
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const cached=await cache.match(event.request);
    if(cached)return cached;
    const response=await fetch(event.request);
    if(response.ok&&url.origin===self.location.origin&&(url.pathname.includes("/data/knowledge/")||url.pathname.includes("/art/"))){
      await cache.put(event.request,response.clone());
    }
    return response;
  })());
});
