/* ==========================================================================
   湾区非遗 v4.0 · API 客户端（API 模式专用）
   --------------------------------------------------------------------------
   由服务端在 API 模式下注入：window.__GBA_API_MODE__=true + /bootstrap.js + /api-client.js
   演示模式（file:// / standalone.html / 静态 HTTP 无注入）不启用本文件：
   window.__GBA_API_MODE__ 缺失时 enabled=false，所有请求直接拒绝（不联网、不报错）。
   契约：docs/architecture/api-v4-contract.md §9.1
   ========================================================================== */
(function () {
  'use strict';

  if (typeof window === 'undefined') {
    return;
  }
  // 幂等：服务端注入 + standalone 内联、或重复加载时只初始化一次。
  if (window.GBA_API) {
    return;
  }

  var API_BASE = '/api/v1';
  var DEFAULT_TIMEOUT_MS = 8000;
  var UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
  var UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var UPLOAD_PURPOSES = ['post', 'work', 'portfolio'];
  // 契约 §2.3：这四类写接口前端应带 Idempotency-Key。
  var IDEMPOTENT_POSTS = ['/posts', '/bookings', '/orders'];
  var ENABLED = window.__GBA_API_MODE__ === true;
  var errorListeners = [];

  function GbaApiError(status, code, message, details, requestId) {
    this.name = 'ApiError';
    this.status = Number(status) || 0;
    this.code = String(code || 'INTERNAL');
    this.message = String(message || '请求失败，请稍后重试。');
    this.details = details && typeof details === 'object' ? details : {};
    this.requestId = String(requestId || '');
    this.__notified = false;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, GbaApiError);
    } else {
      this.stack = new Error(this.message).stack;
    }
  }
  GbaApiError.prototype = Object.create(Error.prototype);
  GbaApiError.prototype.constructor = GbaApiError;

  function randomId() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
      }
    } catch (error) {
      // 继续走降级实现。
    }
    var bytes = new Uint8Array(16);
    try {
      if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
        window.crypto.getRandomValues(bytes);
      } else {
        for (var index = 0; index < 16; index += 1) {
          bytes[index] = Math.floor(Math.random() * 256);
        }
      }
    } catch (error) {
      for (var fallback = 0; fallback < 16; fallback += 1) {
        bytes[fallback] = Math.floor(Math.random() * 256);
      }
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    var hex = '';
    for (var i = 0; i < 16; i += 1) {
      hex += (bytes[i] + 0x100).toString(16).slice(1);
    }
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) + '-' +
      hex.slice(16, 20) + '-' + hex.slice(20);
  }

  function readCookie(name) {
    try {
      var pairs = String(document.cookie || '').split(';');
      for (var index = 0; index < pairs.length; index += 1) {
        var pair = pairs[index].trim();
        if (pair.indexOf(name + '=') === 0) {
          return decodeURIComponent(pair.slice(name.length + 1));
        }
      }
    } catch (error) {
      // 某些环境（file://、隐私模式）读 cookie 会抛错，忽略即可。
    }
    return '';
  }

  function getCsrfToken() {
    var cookieToken = readCookie('gba_csrf');
    if (cookieToken) {
      return cookieToken;
    }
    var bootstrap = window.__GBA_BOOTSTRAP__;
    if (bootstrap && typeof bootstrap.csrfToken === 'string') {
      return bootstrap.csrfToken;
    }
    return '';
  }

  function notifyError(error) {
    if (!error || error.__notified) {
      return;
    }
    error.__notified = true;
    var listeners = errorListeners.slice();
    for (var index = 0; index < listeners.length; index += 1) {
      try {
        listeners[index](error);
      } catch (listenerError) {
        // 监听器自身异常不能影响请求链。
      }
    }
  }

  function onError(callback) {
    if (typeof callback !== 'function') {
      return function () {};
    }
    errorListeners.push(callback);
    return function offError() {
      var index = errorListeners.indexOf(callback);
      if (index >= 0) {
        errorListeners.splice(index, 1);
      }
    };
  }

  function normalizePath(path) {
    var value = String(path || '');
    if (!value) {
      return API_BASE;
    }
    if (value.indexOf(API_BASE) === 0) {
      return value;
    }
    if (value.charAt(0) !== '/') {
      value = '/' + value;
    }
    return API_BASE + value;
  }

  function isIdempotentPost(url) {
    var path = url.split('?')[0];
    // url 已补全 /api/v1 前缀；这里按相对路径匹配契约 §2.3 的四类写接口。
    var relative = path.indexOf(API_BASE) === 0 ? path.slice(API_BASE.length) : path;
    if (IDEMPOTENT_POSTS.indexOf(relative) >= 0) {
      return true;
    }
    return /^\/posts\/[^/]+\/comments$/.test(relative);
  }

  function defaultMessage(status) {
    if (status === 401) {
      return '请先登录后再操作。';
    }
    if (status === 403) {
      return '没有权限执行该操作。';
    }
    if (status === 404) {
      return '内容不存在或已删除。';
    }
    if (status === 409) {
      return '操作与当前状态冲突，请刷新后重试。';
    }
    if (status === 422) {
      return '提交的信息未通过校验，请检查后重试。';
    }
    if (status === 429) {
      return '操作太频繁，请稍后再试。';
    }
    if (status === 413) {
      return '内容过大，请压缩后重试。';
    }
    return '请求失败（HTTP ' + status + '），请稍后重试。';
  }

  function parseResponseBody(response) {
    if (response.status === 204 || response.status === 205) {
      return Promise.resolve(null);
    }
    return response.text().then(function (text) {
      if (!text) {
        return null;
      }
      try {
        return JSON.parse(text);
      } catch (error) {
        return { __text: text.slice(0, 2000) };
      }
    });
  }

  function toApiError(response, data) {
    var body = data && data.error && typeof data.error === 'object' ? data.error : null;
    var status = response.status;
    var code = body && body.code ? String(body.code) : (status === 0 ? 'NETWORK_ERROR' : 'INTERNAL');
    var message = body && body.message ? String(body.message) : defaultMessage(status);
    var requestId = (body && body.requestId) || response.headers.get('X-Request-Id') || '';
    var details = body && body.details && typeof body.details === 'object' ? body.details : {};
    return new GbaApiError(status, code, message, details, requestId);
  }

  function doFetch(url, init, timeoutMs) {
    var controller = null;
    var timer = 0;
    if (typeof window.AbortController === 'function') {
      controller = new window.AbortController();
      init.signal = controller.signal;
      timer = window.setTimeout(function () {
        try {
          controller.abort();
        } catch (error) {
          // 忽略取消失败。
        }
      }, timeoutMs);
    }
    return fetch(url, init).then(function (response) {
      if (timer) {
        window.clearTimeout(timer);
      }
      return response;
    }, function (error) {
      if (timer) {
        window.clearTimeout(timer);
      }
      throw error;
    });
  }

  async function request(method, path, body, options) {
    var opts = options || {};
    if (!ENABLED) {
      var disabled = new GbaApiError(0, 'NOT_API_MODE', '当前是离线演示模式，未连接服务端。', {}, '');
      notifyError(disabled);
      throw disabled;
    }
    var verb = String(method || 'GET').toUpperCase();
    var url = normalizePath(path);
    var requestId = randomId();
    var headers = {
      'Accept': 'application/json',
      'X-Request-Id': requestId
    };
    var hasBody = body !== undefined && body !== null;
    var payload;
    if (hasBody) {
      headers['Content-Type'] = 'application/json; charset=utf-8';
      payload = JSON.stringify(body);
    }
    if (verb !== 'GET' && verb !== 'HEAD') {
      var csrfToken = getCsrfToken();
      if (csrfToken) {
        headers['X-CSRF-Token'] = csrfToken;
      }
      if (verb === 'POST' && isIdempotentPost(url)) {
        var idempotencyKey = opts.idempotencyKey || randomId();
        headers['Idempotency-Key'] = idempotencyKey;
      } else if (opts.idempotencyKey) {
        headers['Idempotency-Key'] = opts.idempotencyKey;
      }
    }

    var timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : DEFAULT_TIMEOUT_MS;
    var attempts = opts.retry === false ? 1 : 2;
    var lastNetworkError = null;

    for (var attempt = 0; attempt < attempts; attempt += 1) {
      var response = null;
      try {
        response = await doFetch(url, {
          method: verb,
          credentials: 'same-origin',
          headers: headers,
          body: payload,
          cache: 'no-store',
          redirect: 'follow'
        }, timeoutMs);
      } catch (error) {
        lastNetworkError = error;
        if (attempt < attempts - 1) {
          continue;
        }
        break;
      }

      var data = await parseResponseBody(response);
      if (response.status >= 500 && attempt < attempts - 1) {
        continue;
      }
      if (!response.ok) {
        var apiError = toApiError(response, data);
        notifyError(apiError);
        throw apiError;
      }
      return data;
    }

    var timedOut = Boolean(lastNetworkError && lastNetworkError.name === 'AbortError');
    var networkError = new GbaApiError(
      0,
      timedOut ? 'TIMEOUT' : 'NETWORK_ERROR',
      timedOut ? '请求超时，请稍后重试。' : '网络连接失败，请检查网络后重试。',
      { cause: String((lastNetworkError && lastNetworkError.message) || lastNetworkError || '') },
      requestId
    );
    notifyError(networkError);
    throw networkError;
  }

  function get(path, options) {
    return request('GET', path, undefined, options);
  }

  function post(path, body, options) {
    return request('POST', path, body, options);
  }

  function patch(path, body, options) {
    return request('PATCH', path, body, options);
  }

  function del(path, options) {
    return request('DELETE', path, undefined, options);
  }

  function sendSms(phone) {
    // 短信发送与验证码校验不重试：重试会触发限流或消耗验证码尝试次数。
    return request('POST', '/auth/sms/send', { phone: phone }, { retry: false }).then(function (data) {
      return data && typeof data === 'object' ? data : {};
    });
  }

  function loginBySms(phone, code) {
    return request('POST', '/auth/sms/verify', { phone: phone, code: code }, { retry: false }).then(function (data) {
      if (data && data.user) {
        return data.user;
      }
      return data;
    });
  }

  function logout() {
    return request('POST', '/auth/logout', undefined, { retry: false }).then(function () {
      return undefined;
    });
  }

  function readDataUrl(value) {
    var dataUrl = String(value || '');
    var match = /^data:([^;,]+)(?:;charset=[^;,]+)?;base64,([\s\S]+)$/i.exec(dataUrl);
    if (!match) {
      return null;
    }
    return { mime: match[1].toLowerCase(), base64: match[2].replace(/\s+/g, '') };
  }

  function readFileDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('file-read-error'));
      };
      reader.onload = function () {
        resolve(String(reader.result || ''));
      };
      reader.readAsDataURL(file);
    });
  }

  function base64ByteSize(base64) {
    var raw = String(base64 || '').replace(/\s+/g, '');
    if (!raw) {
      return 0;
    }
    var padding = raw.indexOf('=') >= 0 ? raw.length - raw.indexOf('=') : 0;
    return Math.floor((raw.length * 3) / 4) - padding;
  }

  function normalizePurpose(purpose) {
    var value = String(purpose || 'post');
    return UPLOAD_PURPOSES.indexOf(value) >= 0 ? value : 'post';
  }

  async function readUploadSource(file) {
    var source = null;
    if (typeof file === 'string') {
      source = readDataUrl(file);
      if (!source) {
        throw new GbaApiError(0, 'VALIDATION_FAILED', '图片数据格式不正确，请重新选择图片。', {}, '');
      }
    } else if (file && typeof file === 'object' && typeof file.size === 'number') {
      var dataUrl = await readFileDataUrl(file);
      source = readDataUrl(dataUrl);
      if (!source) {
        throw new GbaApiError(0, 'VALIDATION_FAILED', '图片读取失败，请换一张 JPG / PNG / WebP 图片。', {}, '');
      }
      if (file.type && UPLOAD_TYPES.indexOf(String(file.type).toLowerCase()) >= 0) {
        source.mime = String(file.type).toLowerCase();
      }
    } else {
      throw new GbaApiError(0, 'VALIDATION_FAILED', '请选择要上传的图片文件。', {}, '');
    }
    if (UPLOAD_TYPES.indexOf(source.mime) < 0) {
      throw new GbaApiError(415, 'UNSUPPORTED_MEDIA', '仅支持 JPG / PNG / WebP 图片。', { mime: source.mime }, '');
    }
    var size = base64ByteSize(source.base64);
    if (!size) {
      throw new GbaApiError(0, 'VALIDATION_FAILED', '图片内容为空，请重新选择。', {}, '');
    }
    if (size > UPLOAD_MAX_BYTES) {
      throw new GbaApiError(413, 'PAYLOAD_TOO_LARGE', '图片超过 5MB，请压缩后重试。', { size: size }, '');
    }
    return { mime: source.mime, base64: source.base64, size: size };
  }

  async function uploadImage(file, purpose) {
    var upload = null;
    try {
      upload = await readUploadSource(file);
    } catch (error) {
      var readError = error instanceof GbaApiError
        ? error
        : new GbaApiError(0, 'VALIDATION_FAILED', '图片读取失败，请换一张图片。', {}, '');
      notifyError(readError);
      throw readError;
    }
    var result = await request('POST', '/uploads', {
      purpose: normalizePurpose(purpose),
      mime: upload.mime,
      size: upload.size,
      data: upload.base64
    }, { timeoutMs: 20000 });
    if (!result || typeof result.url !== 'string' || !result.url) {
      var malformed = new GbaApiError(0, 'INTERNAL', '上传接口未返回图片地址。', {}, '');
      notifyError(malformed);
      throw malformed;
    }
    return result;
  }

  window.GBA_API = {
    enabled: ENABLED,
    base: API_BASE,
    csrf: getCsrfToken,
    randomId: randomId,
    ApiError: GbaApiError,
    request: request,
    get: get,
    post: post,
    patch: patch,
    del: del,
    sendSms: sendSms,
    loginBySms: loginBySms,
    logout: logout,
    uploadImage: uploadImage,
    onError: onError
  };
})();