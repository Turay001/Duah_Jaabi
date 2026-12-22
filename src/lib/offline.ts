export async function registerOffline() {
 if (!('serviceWorker' in navigator)) return;
 const host=location.hostname.toLowerCase();
 const preview=/^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(host.split('.')[0]??'')&&/\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(host);
 const blocked=!import.meta.env.PROD || window.self!==window.top || preview || /^project--.+-dev\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(host) || /(^|\.)(lovableproject\.com|lovableproject-dev\.com|beta\.lovable\.dev)$/.test(host) || new URLSearchParams(location.search).get('sw')==='off';
 if(blocked){for(const r of await navigator.serviceWorker.getRegistrations()) if(new URL(r.active?.scriptURL??r.installing?.scriptURL??r.waiting?.scriptURL??location.href).pathname==='/sw.js') await r.unregister(); return;}
 const r=await navigator.serviceWorker.register('/sw.js');
 await navigator.serviceWorker.ready;
 try {const cache=await caches.open(`workbox-runtime-${r.scope}`); if(!(await cache.match(location.pathname))) await cache.add(location.pathname);}catch{/* Offline navigation will retry after the next successful page visit. */}
}
export async function clearMemberCache(){if('caches' in window)for(const name of await caches.keys())if(name.startsWith('duah-card')||name.startsWith('workbox-runtime-'))await caches.delete(name);}
