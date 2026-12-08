/* ==========================================================================
   湾区非遗 · 启动外移脚本（CSP script-src 'self' 兼容）
   --------------------------------------------------------------------------
   原 index.html 唯一的内联 script 标签（manifest 动态注入）原样外移到这里，
   服务端 CSP 为 script-src 'self'（不含 'unsafe-inline'），内联脚本会被拦截。

   · 仅 http(s) 环境挂载 manifest（file:// 下 Chrome 读取 manifest 会报 CORS）。
   · manifest 路径由宿主 script 标签的 data-manifest 属性声明（standalone 内联时没有该属性）；
     standalone.html 内联本文件时没有 data-manifest，因此不会挂载 manifest，
     保证单文件版零外部依赖、双击可运行。
   ========================================================================== */
(function () {
  'use strict';

  var current = document.currentScript;
  if (!current || typeof current.getAttribute !== 'function') {
    return;
  }
  var manifestHref = current.getAttribute('data-manifest');
  if (!manifestHref) {
    return;
  }
  if (location.protocol !== 'http:' && location.protocol !== 'https:') {
    return;
  }

  var manifest = document.createElement('link');
  manifest.rel = 'manifest';
  manifest.href = manifestHref;
  document.head.appendChild(manifest);
})();