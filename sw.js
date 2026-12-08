/* 湾区非遗 · 可选 PWA Service Worker（v4.8 性能策略）
   仅在 http/https 下注册；直接双击 index.html（file://）时会自动跳过。

   v4.8 策略：
   - install 只预缓存“小壳”（index/styles/boot/manifest/icons）；不再在 install 阶段重复下载
     大文件 data.js（v4.7 约 1.9MB）与 app.js（约 0.5MB），避免与首屏资源竞争。
   - data.js / app.js / geo-data.js / 图片 / 缩略图走 runtime 缓存：首次访问由页面加载，
     页面在 SW 就绪后通过 postMessage({type:'prewarm-runtime'}) 把已下载的脚本与首屏图片
     写入 runtime cache（命中浏览器 HTTP 缓存，通常不再产生新流量），二次访问 cache-first。
   - 版本升级：activate 清理非当前版本 cache；DELETE 旧 shell/runtime。
   - 离线：navigation network-first → cache fallback（index.html），静态资源 cache-first。
   - API / bootstrap 请求不经过 SW 缓存（v4 契约不变）。
*/
const CACHE_VERSION = 'heritage-shell-v5.1.0';
const RUNTIME_CACHE = 'heritage-runtime-v5.1.0';

// 完整资源清单（供版本/资源校验与未来预热使用；install 只用下面的 INSTALL_SHELL 小壳）。
const APP_SHELL = [
  './',
  './index.html',
  './boot-inline.js?v=5.1.0',
  './styles.css?v=5.1.0',
  './manifest.json',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './assets/images/lion-street.webp',
  './assets/images/lion-portrait.webp',
  './assets/images/cantonese-opera.webp',
  './assets/images/opera-stage.webp',
  './assets/images/embroidery-hoop.webp',
  './assets/images/embroidery-hands.webp',
  './assets/images/bamboo-weaving.webp',
  './assets/images/incense-hands.webp',
  './assets/images/incense-burner.webp',
  './assets/images/fish-lantern.webp',
  './assets/images/tea-set.webp',
  './assets/images/temple-statue.webp',
  './assets/images/calligraphy-hands.webp',
  './assets/images/ceramic-jars.webp'
];

// install 实际预缓存的小壳：体积小、首屏必需、不含 data.js/app.js/大图。
const INSTALL_SHELL = [
  './',
  './index.html',
  './boot-inline.js?v=5.1.0',
  './styles.css?v=5.1.0',
  './manifest.json',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

// 页面 prewarm 兜底清单（页面会传实际 URL；这里的清单用于无消息时的保守预热）。
const SAFE_RUNTIME_URLS = [
  './data.lite.js?v=5.1.0',
  './app.js?v=5.1.0',
  './geo-data.js?v=5.1.0'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(function (cache) {
      return cache.addAll(INSTALL_SHELL).catch(function () {
        // 单个资源失败不应阻止 App 壳层安装。
      });
    }).then(function () {
      self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE_VERSION && key !== RUNTIME_CACHE) {
          return caches.delete(key);
        }
        return Promise.resolve();
      }));
    }).then(function () {
      self.clients.claim();
    })
  );
});

function isCacheableSameOriginRequest(url) {
  if (url.origin !== self.location.origin) {
    return false;
  }
  if (url.pathname.indexOf('/api/') === 0) {
    return false;
  }
  if (url.pathname === '/bootstrap' || url.pathname === '/bootstrap.js') {
    return false;
  }
  return true;
}

function putRuntime(request, response) {
  if (!response || !response.ok) {
    return Promise.resolve();
  }
  const copy = response.clone();
  return caches.open(RUNTIME_CACHE).then(function (cache) {
    return cache.put(request, copy).catch(function () {});
  }).catch(function () {});
}

function prewarmRuntime(urls) {
  const unique = (Array.isArray(urls) ? urls : []).filter(function (url, index, list) {
    return typeof url === 'string' && url && list.indexOf(url) === index;
  });
  return caches.open(RUNTIME_CACHE).then(function (cache) {
    return Promise.all(unique.map(function (url) {
      let absolute;
      try {
        absolute = new URL(url, self.location.origin).href;
      } catch (error) {
        return Promise.resolve();
      }
      return cache.match(absolute).then(function (hit) {
        if (hit) {
          return undefined;
        }
        return fetch(absolute, { credentials: 'same-origin' }).then(function (response) {
          return cache.put(absolute, response.clone()).catch(function () {});
        }).catch(function () {
          // 预热失败不影响页面；下次请求仍可 runtime 缓存。
        });
      });
    }));
  });
}

self.addEventListener('message', function (event) {
  const data = event.data || {};
  if (data.type === 'prewarm-runtime') {
    event.waitUntil(prewarmRuntime(data.urls && data.urls.length ? data.urls : SAFE_RUNTIME_URLS));
  }
});

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);

  // v4 契约：API 请求与 bootstrap 引导脚本不经过 Service Worker 缓存。
  if (!isCacheableSameOriginRequest(url)) {
    return;
  }

  // 导航：network-first；离线/失败回退 index.html。
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then(function (response) {
        putRuntime(request, response.clone());
        return response;
      }).catch(function () {
        return caches.match(request).then(function (cached) {
          return cached || caches.match('./index.html') || caches.match('./');
        });
      })
    );
    return;
  }

  // 静态资源（JS/CSS/图片/缩略图）：cache-first，miss 后网络并写入 runtime。
  event.respondWith(
    caches.match(request).then(function (cached) {
      if (cached) {
        return cached;
      }
      return fetch(request).then(function (response) {
        putRuntime(request, response);
        return response;
      }).catch(function () {
        return caches.match(request);
      });
    })
  );
});