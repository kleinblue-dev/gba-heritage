/* ==========================================================================
   湾区非遗 · 静态 App 交互层
   --------------------------------------------------------------------------
   结构：
   1. 数据、常量与状态
   2. 通用工具 / Toast / Bottom Sheet
   3. 首页地图与内容渲染
   4. 社区渲染与互动
   5. 商城渲染
   6. 我的 / 上传 / AI 初筛
   7. 隐藏审核面板
   8. 路由与启动
   ========================================================================== */
(function () {
  'use strict';

  const DATA = window.HERITAGE_DATA;

  if (!DATA || !document.getElementById('appShell')) {
    return;
  }

  // v4 契约 §1.1：API 模式由服务端在 data.js 之前注入
  // window.__GBA_API_MODE__ 标记 + /bootstrap.js + /api-client.js（均由服务端注入，前端不硬编码顺序）。
  // 演示模式（file:// / standalone.html / 静态 HTTP 无注入）继续走原有 localStorage 逻辑。
  const API_MODE = Boolean(window.__GBA_API_MODE__ === true && window.GBA_API && window.GBA_API.enabled);
  const api = API_MODE ? window.GBA_API : null;

  const regions = Array.isArray(DATA.regions) ? DATA.regions : [];
  const creators = Array.isArray(DATA.creators) ? DATA.creators : [];
  const basePosts = Array.isArray(DATA.posts) ? DATA.posts : [];
  const products = Array.isArray(DATA.products) ? DATA.products : [];
  const experiences = Array.isArray(DATA.experiences) ? DATA.experiences : [];
  const commentsSeed = Array.isArray(DATA.commentsSeed) ? DATA.commentsSeed : [];
  const latestWorks = Array.isArray(DATA.latestWorks) ? DATA.latestWorks : [];
  const initialWorks = Array.isArray(DATA.myWorks) ? DATA.myWorks : [];
  const sensitiveWords = Array.isArray(DATA.sensitiveWords) ? DATA.sensitiveWords : [];
  const faqs = Array.isArray(DATA.faqs) ? DATA.faqs : [];
  const creatorCategories = Array.isArray(DATA.creatorCategories) ? DATA.creatorCategories : [];
  const authConfig = DATA.authConfig && typeof DATA.authConfig === 'object' ? DATA.authConfig : {};
  const demoAccounts = Array.isArray(DATA.demoAccounts) ? DATA.demoAccounts : [];
  const creatorApplicationsSeed = Array.isArray(DATA.creatorApplicationsSeed) ? DATA.creatorApplicationsSeed : [];
  const pendingPostsSeed = Array.isArray(DATA.pendingPostsSeed) ? DATA.pendingPostsSeed : [];
  const heritageSources = Array.isArray(DATA.heritageSources) ? DATA.heritageSources : [];
  const photoCredits = DATA.photoCredits && typeof DATA.photoCredits === 'object' ? DATA.photoCredits : {};
  const DEMO_OTP = safeString(authConfig.demoOtp, '888888');
  const OTP_COOLDOWN = Number(authConfig.otpCooldownSeconds) > 0 ? Number(authConfig.otpCooldownSeconds) : 60;
  const PHONE_PATTERN = new RegExp(safeString(authConfig.phonePattern, '^1[3-9]\\d{9}$'));

  const STORAGE = {
    likedPosts: 'heritage_liked_posts',
    posts: 'heritage_posts',
    works: 'heritage_works',
    history: 'heritage_history',
    accounts: 'heritage_accounts',
    session: 'heritage_session',
    creatorApplications: 'heritage_creator_apps',
    comments: 'heritage_comments',
    cart: 'heritage_cart',
    bookings: 'heritage_bookings',
    orders: 'heritage_orders',
    favorites: 'heritage_favorites'
  };

  const ROUTES = ['home', 'community', 'mall', 'profile', 'search', 'login', 'creator', 'audit'];
  const FOCUS_ROUTES = ['search', 'login', 'creator', 'audit'];
  const ECHARTS_CDN = 'https://cdn.jsdelivr.net/npm/echarts@5.5.1/dist/echarts.min.js';
  const GEO_DATA = window.HERITAGE_GEO && typeof window.HERITAGE_GEO === 'object' ? window.HERITAGE_GEO : null;
  const GEO_PROJ = GEO_DATA && GEO_DATA.proj && typeof GEO_DATA.proj === 'object' ? GEO_DATA.proj : null;
  const MAP_NAME = 'gba-heritage-svg';
  // v4.2：viewBox 尺寸取自 geo-data.js 投影参数（360×272），不写死。
  const SVG_WIDTH = GEO_PROJ && Number(GEO_PROJ.viewWidth) > 0 ? Number(GEO_PROJ.viewWidth) : 360;
  const SVG_HEIGHT = GEO_PROJ && Number(GEO_PROJ.viewHeight) > 0 ? Number(GEO_PROJ.viewHeight) : 272;
  const VALID_STATUSES = ['pending', 'approved', 'rejected'];
  const VALID_AI_STATUSES = ['passed', 'flagged'];
  const VALID_TONES = ['jade', 'ochre', 'moss', 'ink', 'clay', 'dusk'];
  const VALID_AVATAR_TONES = ['ochre', 'jade', 'moss', 'dusk', 'ink', 'clay'];
  const VALID_AUTH_PROVIDERS = ['wechat', 'phone', 'demo'];
  const REVIEW_TABS = [
    { id: 'works', label: '作品复核' },
    { id: 'posts', label: '社区帖子' },
    { id: 'comments', label: '评论' },
    { id: 'creators', label: '创作者认证' }
  ];
  const SEARCH_TYPES = [
    { id: 'all', label: '全部' },
    { id: 'projects', label: '非遗项目' },
    { id: 'products', label: '材料包' },
    { id: 'experiences', label: '体验' },
    { id: 'posts', label: '社区' }
  ];
  const BOOKING_STATUSES = ['confirmed', 'cancelled'];
  const ORDER_STATUSES = ['pending_payment', 'paid', 'shipped', 'completed', 'cancelled', 'after_sale', 'refunded'];
  const VERIFICATION_STATUSES = ['unverified', 'pending', 'verified'];
  const ROLE_LABELS = {
    guest: '访客',
    member: '注册会员',
    creator: '认证创作者',
    operator: '演示运营'
  };
  const ROLE_PERMISSIONS = {
    guest: ['browse', 'search'],
    member: ['browse', 'search', 'book', 'order', 'post', 'comment'],
    creator: ['browse', 'search', 'book', 'order', 'post', 'comment', 'upload', 'manageOwn'],
    operator: ['browse', 'search', 'book', 'order', 'post', 'comment', 'upload', 'manageOwn', 'review', 'manageOrders', 'verify']
  };
  const ORDER_STATUS_META = {
    pending_payment: { label: '待付款', tone: 'warm' },
    paid: { label: '待发货', tone: 'jade' },
    shipped: { label: '待收货', tone: 'jade' },
    completed: { label: '已完成', tone: 'muted' },
    cancelled: { label: '已取消', tone: 'muted' },
    after_sale: { label: '售后中', tone: 'warm' },
    refunded: { label: '已退款', tone: 'muted' }
  };

  const PAGE_META = {
    home: {
      kicker: 'GREATER BAY AREA · HERITAGE',
      title: '湾区非遗',
      subtitle: '让岭南手艺，被更多人看见',
      seal: ['岭南', '手作'],
      doc: '湾区非遗'
    },
    community: {
      kicker: 'CRAFT COMMUNITY · 手作现场',
      title: '社区',
      subtitle: '手艺人的日常，正在发生',
      seal: ['湾区', '同好'],
      doc: '社区'
    },
    mall: {
      kicker: 'HERITAGE MARKET · 非遗好物',
      title: '非遗好物',
      subtitle: '从一份材料包开始，动手体验岭南',
      seal: ['岭南', '好物'],
      doc: '商城'
    },
    profile: {
      kicker: 'MY CRAFT JOURNAL · 我的',
      title: '我的',
      subtitle: '收藏你的湾区手作足迹',
      seal: ['一方', '手作'],
      doc: '我的'
    },
    search: {
      kicker: 'FIND YOUR CRAFT · 检索',
      title: '非遗检索',
      subtitle: '找项目、材料包、体验和同好',
      seal: ['湾区', '寻艺'],
      doc: '非遗检索'
    },
    login: {
      kicker: 'ONE IDENTITY · MANY CRAFTS',
      title: '登录',
      subtitle: '用一个身份，收好你的湾区手作',
      seal: ['身份', '通道'],
      doc: '登录'
    },
    creator: {
      kicker: 'CREATOR STUDIO · 创作者中心',
      title: '创作者中心',
      subtitle: '从申请认证，到作品被看见',
      seal: ['创作', '现场'],
      doc: '创作者中心'
    },
    audit: {
      kicker: 'REVIEW CONSOLE · DEMO',
      title: '审核中心',
      subtitle: 'AI 初筛之后，人工再确认',
      seal: ['人工', '复核'],
      doc: '审核中心'
    }
  };

  const MAP_FILLS = {
    foshan: '#e2eee7',
    guangzhou: '#e8f1ea',
    shenzhen: '#dcebe5',
    dongguan: '#e1ede6',
    zhuhai: '#e6efe8',
    zhongshan: '#eaf1e8',
    jiangmen: '#e3ede5',
    huizhou: '#dfece6',
    zhaoqing: '#e7efe8',
    hongkong: '#dbe9e4',
    macau: '#e9f0e9'
  };

  const MAP_LAYERS = {
    city: { label: '城市' },
    projects: { label: '项目' },
    experiences: { label: '体验' },
    creators: { label: '创作者' }
  };

  const EMPTY_IMAGE_PLACEHOLDER = '<svg class="icon" aria-hidden="true"><use href="#icon-image"></use></svg>';

  const els = {
    appShell: document.getElementById('appShell'),
    appHeader: document.getElementById('appHeader'),
    appMain: document.getElementById('appMain'),
    headerBack: document.getElementById('headerBack'),
    headerKicker: document.getElementById('headerKicker'),
    headerTitle: document.getElementById('headerTitle'),
    headerSubtitle: document.getElementById('headerSubtitle'),
    headerSeal: document.getElementById('headerSeal'),
    tabbar: document.getElementById('tabbar'),
    desktopNav: document.getElementById('desktopNav'),
    tabs: Array.from(document.querySelectorAll('[data-route].tab-item')),
    desktopNavLinks: Array.from(document.querySelectorAll('#desktopNav [data-route]')),
    pages: Array.from(document.querySelectorAll('.page[data-page]')),
    communityFabs: document.getElementById('communityFabs'),
    aiFab: document.getElementById('aiFab'),
    composeFab: document.getElementById('composeFab'),
    mapCanvas: document.getElementById('heritageMap'),
    mapLayerBadge: document.getElementById('mapLayerBadge'),
    mapLocateBtn: document.querySelector('[data-map-locate]'),
    experienceFilters: document.getElementById('experienceFilters'),
    mapSelectedName: document.getElementById('mapSelectedName'),
    mapSelectedMeta: document.getElementById('mapSelectedMeta'),
    mapSelectedEn: document.getElementById('mapSelectedEn'),
    mapSelectedTagline: document.getElementById('mapSelectedTagline'),
    mapSelectedIndex: document.getElementById('mapSelectedIndex'),
    regionChips: document.getElementById('regionChips'),
    viewRegionBtn: document.getElementById('viewRegionBtn'),
    regionProjects: document.getElementById('regionProjects'),
    regionName: document.getElementById('regionName'),
    regionCount: document.getElementById('regionCount'),
    regionTagline: document.getElementById('regionTagline'),
    regionProjectList: document.getElementById('regionProjectList'),
    latestScroller: document.getElementById('latestScroller'),
    experienceList: document.getElementById('experienceList'),
    communityAvatars: document.getElementById('communityAvatars'),
    communityCount: document.getElementById('communityCount'),
    communityFilters: document.getElementById('communityFilters'),
    communityFeed: document.getElementById('communityFeed'),
    productList: document.getElementById('productList'),
    mallFilters: document.getElementById('mallFilters'),
    mallProductCount: document.getElementById('mallProductCount'),
    mallCartCount: document.getElementById('mallCartCount'),
    mallFabs: document.getElementById('mallFabs'),
    mallCartFab: document.getElementById('mallCartFab'),
    mallCartFabCount: document.getElementById('mallCartFabCount'),
    searchContent: document.getElementById('searchContent'),
    profileContent: document.getElementById('profileContent'),
    loginContent: document.getElementById('loginContent'),
    creatorContent: document.getElementById('creatorContent'),
    auditContent: document.getElementById('auditContent'),
    sheetLayer: document.getElementById('sheetLayer'),
    sheetPanel: document.getElementById('sheetPanel'),
    sheetEyebrow: document.getElementById('sheetEyebrow'),
    sheetTitle: document.getElementById('sheetTitle'),
    sheetBody: document.getElementById('sheetBody'),
    toastRegion: document.getElementById('toastRegion')
  };

  /* ------------------------------------------------------------------------
     1. Storage, state, validation
     ------------------------------------------------------------------------ */
  let storageWarningShown = false;
  let uiReady = false;

  function readJSON(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) {
        return fallback;
      }
      return JSON.parse(raw);
    } catch (error) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      if (uiReady && !storageWarningShown) {
        storageWarningShown = true;
        showToast('浏览器本地存储不可用或被写满，部分状态可能无法保留。', { warm: true });
      }
      return false;
    }
  }

  function safeString(value, fallback) {
    return typeof value === 'string' && value.trim() ? value : (fallback || '');
  }

  function validTimestamp(value) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value) {
      const parsed = Date.parse(value.length === 10 ? value + 'T12:00:00' : value);
      return Number.isNaN(parsed) ? 0 : parsed;
    }
    return 0;
  }

  function normalizeHits(value) {
    if (!Array.isArray(value)) {
      return [];
    }
    return value
      .filter(function (word) {
        return typeof word === 'string' && word.trim();
      })
      .map(function (word) {
        return word.trim().slice(0, 20);
      })
      .slice(0, 20);
  }

  function normalizeWork(raw) {
    if (!raw || typeof raw !== 'object') {
      return null;
    }

    const name = safeString(raw.name).trim();
    if (!name) {
      return null;
    }

    const regionName = safeString(raw.region);
    const matchedRegion = regions.find(function (item) {
      return item.name === regionName || item.id === raw.regionId;
    });
    const status = VALID_STATUSES.indexOf(raw.status) >= 0 ? raw.status : 'pending';
    const aiStatus = VALID_AI_STATUSES.indexOf(raw.aiStatus) >= 0 ? raw.aiStatus : 'passed';
    const tone = VALID_TONES.indexOf(raw.tone) >= 0 ? raw.tone : 'jade';

    return {
      id: safeString(raw.id, 'work-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7)),
      authorId: safeString(raw.authorId),
      authorName: safeString(raw.authorName, '本地创作者').slice(0, 30),
      name: name.slice(0, 60),
      regionId: matchedRegion ? matchedRegion.id : safeString(raw.regionId),
      region: matchedRegion ? matchedRegion.name : regionName,
      intro: safeString(raw.intro).slice(0, 500),
      emoji: safeString(raw.emoji, '🧶').slice(0, 8),
      tone: tone,
      status: status,
      aiStatus: aiStatus,
      aiHits: normalizeHits(raw.aiHits),
      createdAt: raw.createdAt || Date.now(),
      timeLabel: safeString(raw.timeLabel),
      reviewNote: safeString(raw.reviewNote),
      reviewedAt: raw.reviewedAt || null,
      image: safeString(raw.image)
    };
  }

  function normalizeUserPost(raw) {
    if (!raw || typeof raw !== 'object') {
      return null;
    }

    const content = safeString(raw.content).trim();
    if (!content) {
      return null;
    }

    const tone = VALID_AVATAR_TONES.indexOf(raw.avatarTone) >= 0 ? raw.avatarTone : 'ochre';
    const imageTone = VALID_TONES.indexOf(raw.imageTone) >= 0 ? raw.imageTone : 'jade';
    const status = VALID_STATUSES.indexOf(raw.status) >= 0 ? raw.status : 'approved';
    const aiStatus = VALID_AI_STATUSES.indexOf(raw.aiStatus) >= 0 ? raw.aiStatus : 'passed';

    return {
      id: safeString(raw.id, 'user-post-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7)),
      authorId: safeString(raw.authorId, 'legacy-local'),
      nickname: safeString(raw.nickname, '湾区新手艺人').slice(0, 24),
      avatar: safeString(raw.avatar, '新').slice(0, 2),
      avatarTone: tone,
      isCreator: Boolean(raw.isCreator),
      status: status,
      aiStatus: aiStatus,
      aiHits: normalizeHits(raw.aiHits),
      reviewNote: safeString(raw.reviewNote),
      reviewedAt: raw.reviewedAt || null,
      location: safeString(raw.location, '我的工作台').slice(0, 30),
      time: safeString(raw.time, '刚刚'),
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : validTimestamp(raw.createdAt),
      topic: safeString(raw.topic, '#新手上路').slice(0, 30),
      content: content.slice(0, 280),
      image: safeString(raw.image),
      emoji: safeString(raw.emoji, '🧶').slice(0, 8),
      imageTone: imageTone,
      imageCaption: safeString(raw.imageCaption, '我的本地图片').slice(0, 40),
      likes: Number.isFinite(Number(raw.likes)) ? Math.max(0, Number(raw.likes)) : 0,
      isOwn: true
    };
  }

  function normalizeAccount(raw) {
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    const id = safeString(raw.id);
    if (!id) {
      return null;
    }
    const provider = VALID_AUTH_PROVIDERS.indexOf(raw.provider) >= 0 ? raw.provider : 'phone';
    const phone = safeString(raw.phone).replace(/\D/g, '').slice(0, 11);
    const nickname = safeString(raw.nickname, phone ? '手作人' + phone.slice(-4) : '湾区手作人').slice(0, 24);
    const region = regions.find(function (item) {
      return item.id === raw.regionId;
    });
    const avatarTone = VALID_AVATAR_TONES.indexOf(raw.avatarTone) >= 0 ? raw.avatarTone : 'jade';

    return {
      id: id.slice(0, 80),
      provider: provider,
      providerId: safeString(raw.providerId).slice(0, 80),
      nickname: nickname,
      avatar: firstCharacterSafe(raw.avatar || nickname),
      avatarTone: avatarTone,
      phone: phone,
      bio: safeString(raw.bio).slice(0, 240),
      regionId: region ? region.id : '',
      isCreator: Boolean(raw.isCreator),
      creatorSince: raw.creatorSince ? validTimestamp(raw.creatorSince) : null,
      isDemo: Boolean(raw.isDemo),
      maskedPhone: safeString(raw.maskedPhone).slice(0, 24),
      roles: Array.isArray(raw.roles)
        ? raw.roles.filter(function (role) {
            return typeof role === 'string' && role;
          }).slice(0, 8)
        : [],
      verificationStatus: VERIFICATION_STATUSES.indexOf(raw.verificationStatus) >= 0
        ? raw.verificationStatus
        : 'unverified',
      realName: safeString(raw.realName).slice(0, 24),
      verifiedAt: raw.verifiedAt ? validTimestamp(raw.verifiedAt) : null,
      createdAt: raw.createdAt || Date.now(),
      lastLoginAt: raw.lastLoginAt || 0
    };
  }

  function firstCharacterSafe(value) {
    const chars = Array.from(String(value || '湾'));
    return chars.length ? chars[0].slice(0, 2) : '湾';
  }

  function normalizeCreatorApplication(raw) {
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    const userId = safeString(raw.userId);
    if (!userId) {
      return null;
    }
    const status = VALID_STATUSES.indexOf(raw.status) >= 0 ? raw.status : 'pending';
    const aiStatus = VALID_AI_STATUSES.indexOf(raw.aiStatus) >= 0 ? raw.aiStatus : 'passed';
    const region = regions.find(function (item) {
      return item.id === raw.regionId || item.name === raw.region;
    });
    const category = creatorCategories.find(function (item) {
      return item.id === raw.categoryId;
    });

    return {
      id: safeString(raw.id, 'creator-app-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7)),
      userId: userId,
      creatorName: safeString(raw.creatorName).slice(0, 30),
      regionId: region ? region.id : '',
      region: region ? region.name : safeString(raw.region),
      categoryId: category ? category.id : safeString(raw.categoryId),
      categoryName: category ? category.name : safeString(raw.categoryName, '非遗创作'),
      bio: safeString(raw.bio).slice(0, 800),
      plan: safeString(raw.plan).slice(0, 800),
      portfolioImage: safeString(raw.portfolioImage),
      status: status,
      aiStatus: aiStatus,
      aiHits: normalizeHits(raw.aiHits),
      reviewNote: safeString(raw.reviewNote),
      submittedAt: validTimestamp(raw.submittedAt) || Date.now(),
      reviewedAt: raw.reviewedAt ? validTimestamp(raw.reviewedAt) : null
    };
  }

  function normalizeLikedMap(raw) {
    const map = Object.create(null);
    if (Array.isArray(raw) || !raw || typeof raw !== 'object') {
      return map;
    }
    Object.keys(raw).forEach(function (accountId) {
      const values = raw[accountId];
      if (Array.isArray(values)) {
        map[accountId] = values.filter(function (id) {
          return typeof id === 'string' && id;
        });
      }
    });
    return map;
  }

  function mergeSeeds(existing, seeds, normalizer) {
    const list = Array.isArray(existing) ? existing.slice() : [];
    const known = new Set(list.map(function (item) {
      return item && item.id;
    }));
    seeds.forEach(function (seed) {
      if (!seed || !seed.id || known.has(seed.id)) {
        return;
      }
      const normalized = normalizer(seed);
      if (normalized) {
        list.push(normalized);
        known.add(normalized.id);
      }
    });
    return list;
  }

  function normalizeHistory(raw) {
    if (!Array.isArray(raw)) {
      return [];
    }

    const seen = new Set();
    const result = [];

    raw.forEach(function (entry) {
      if (!entry || typeof entry !== 'object') {
        return;
      }
      const key = safeString(entry.key);
      const title = safeString(entry.title);
      if (!key || !title || seen.has(key)) {
        return;
      }
      seen.add(key);
      result.push({
        key: key.slice(0, 80),
        title: title.slice(0, 80),
        meta: safeString(entry.meta).slice(0, 80),
        emoji: safeString(entry.emoji, '✦').slice(0, 8),
        tone: VALID_TONES.indexOf(entry.tone) >= 0 ? entry.tone : 'jade',
        type: safeString(entry.type, 'project'),
        at: validTimestamp(entry.at) || Date.now()
      });
    });

    return result.slice(0, 12);
  }

  function normalizeComment(raw) {
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    const postId = safeString(raw.postId);
    const content = safeString(raw.content).trim();
    if (!postId || !content) {
      return null;
    }
    return {
      id: safeString(raw.id, 'comment-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7)),
      postId: postId,
      authorId: safeString(raw.authorId),
      nickname: safeString(raw.nickname, '湾区同好').slice(0, 24),
      avatar: firstCharacter(safeString(raw.avatar, raw.nickname || '湾')),
      avatarTone: VALID_AVATAR_TONES.indexOf(raw.avatarTone) >= 0 ? raw.avatarTone : 'jade',
      content: content.slice(0, 300),
      status: VALID_STATUSES.indexOf(raw.status) >= 0 ? raw.status : 'pending',
      aiStatus: VALID_AI_STATUSES.indexOf(raw.aiStatus) >= 0 ? raw.aiStatus : 'passed',
      aiHits: normalizeHits(raw.aiHits),
      reviewNote: safeString(raw.reviewNote).slice(0, 180),
      createdAt: validTimestamp(raw.createdAt) || Date.now(),
      reviewedAt: validTimestamp(raw.reviewedAt)
    };
  }

  function normalizeCart(raw) {
    if (!Array.isArray(raw)) {
      return [];
    }
    const merged = [];
    const index = Object.create(null);
    raw.forEach(function (item) {
      if (!item || typeof item !== 'object') {
        return;
      }
      const product = products.find(function (entry) {
        return entry.id === safeString(item.productId);
      });
      if (!product) {
        return;
      }
      const quantity = Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1)));
      if (index[product.id]) {
        index[product.id].quantity = Math.min(99, index[product.id].quantity + quantity);
        return;
      }
      const entry = { productId: product.id, quantity: quantity };
      index[product.id] = entry;
      merged.push(entry);
    });
    return merged;
  }

  function normalizeBooking(raw) {
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    const experience = experiences.find(function (item) {
      return item.id === safeString(raw.experienceId);
    });
    if (!experience) {
      return null;
    }
    const quantity = Math.max(1, Math.min(6, Math.round(Number(raw.quantity) || 1)));
    return {
      id: safeString(raw.id, 'booking-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7)),
      experienceId: experience.id,
      userId: safeString(raw.userId),
      quantity: quantity,
      sessionId: safeString(raw.sessionId),
      sessionDate: safeString(raw.sessionDate),
      sessionTime: safeString(raw.sessionTime),
      sessionLabel: safeString(raw.sessionLabel, experience.nextSession).slice(0, 40),
      contactName: safeString(raw.contactName, '湾区访客').slice(0, 24),
      contactPhone: safeString(raw.contactPhone).slice(0, 24),
      note: safeString(raw.note).slice(0, 160),
      status: BOOKING_STATUSES.indexOf(raw.status) >= 0 ? raw.status : 'confirmed',
      createdAt: validTimestamp(raw.createdAt) || Date.now()
    };
  }

  function normalizeOrder(raw) {
    if (!raw || typeof raw !== 'object') {
      return null;
    }
    const userId = safeString(raw.userId);
    if (!userId || !Array.isArray(raw.items)) {
      return null;
    }
    const items = raw.items.map(function (item) {
      if (!item || typeof item !== 'object') {
        return null;
      }
      const product = products.find(function (entry) {
        return entry.id === safeString(item.productId);
      });
      const quantity = Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1)));
      if (!product) {
        return null;
      }
      return {
        productId: product.id,
        name: safeString(item.name, product.name).slice(0, 60),
        price: Number(item.price) >= 0 ? Number(item.price) : Number(product.price),
        quantity: quantity,
        image: product.image,
        traceCode: safeString(item.traceCode).slice(0, 40)
      };
    }).filter(Boolean);
    if (!items.length) {
      return null;
    }
    const computedTotal = items.reduce(function (sum, item) {
      return sum + item.price * item.quantity;
    }, 0);
    const address = raw.address && typeof raw.address === 'object' ? raw.address : {};
    return {
      id: safeString(raw.id, 'GBA' + Date.now().toString().slice(-8)),
      userId: userId,
      items: items,
      total: Number(raw.total) >= 0 ? Number(raw.total) : computedTotal,
      status: ORDER_STATUSES.indexOf(raw.status) >= 0 ? raw.status : 'pending_payment',
      paymentMethod: safeString(raw.paymentMethod).slice(0, 20),
      address: {
        name: safeString(address.name, '湾区访客').slice(0, 24),
        phone: safeString(address.phone).replace(/\D/g, '').slice(0, 11),
        detail: safeString(address.detail).slice(0, 180)
      },
      note: safeString(raw.note).slice(0, 160),
      createdAt: validTimestamp(raw.createdAt) || Date.now(),
      paidAt: validTimestamp(raw.paidAt),
      shippedAt: validTimestamp(raw.shippedAt),
      completedAt: validTimestamp(raw.completedAt),
      cancelledAt: validTimestamp(raw.cancelledAt),
      afterSaleAt: validTimestamp(raw.afterSaleAt),
      refundedAt: validTimestamp(raw.refundedAt)
    };
  }

  const storedHistory = readJSON(STORAGE.history, []);
  const storedWorksRaw = readJSON(STORAGE.works, null);
  const storedSessionId = readJSON(STORAGE.session, '');
  const storedLikedRaw = readJSON(STORAGE.likedPosts, {});
  const storedPostsRaw = readJSON(STORAGE.posts, null);
  const storedAppsRaw = readJSON(STORAGE.creatorApplications, null);
  const storedCommentsRaw = readJSON(STORAGE.comments, null);
  const storedCartRaw = readJSON(STORAGE.cart, null);
  const storedBookingsRaw = readJSON(STORAGE.bookings, null);
  const storedOrdersRaw = readJSON(STORAGE.orders, null);

  const normalizedStoredAccounts = Array.isArray(readJSON(STORAGE.accounts, []))
    ? readJSON(STORAGE.accounts, []).map(normalizeAccount).filter(Boolean)
    : [];
  const accountSeed = mergeSeeds(normalizedStoredAccounts, demoAccounts, normalizeAccount);
  const sessionAccount = accountSeed.find(function (account) {
    return account.id === storedSessionId;
  }) || null;
  const likedMap = normalizeLikedMap(storedLikedRaw);

  const normalizedStoredPosts = Array.isArray(storedPostsRaw)
    ? storedPostsRaw.map(normalizeUserPost).filter(Boolean)
    : [];
  const postSeed = mergeSeeds(normalizedStoredPosts, pendingPostsSeed, normalizeUserPost);

  const normalizedStoredApps = Array.isArray(storedAppsRaw)
    ? storedAppsRaw.map(normalizeCreatorApplication).filter(Boolean)
    : [];
  const applicationSeed = mergeSeeds(normalizedStoredApps, creatorApplicationsSeed, normalizeCreatorApplication);

  const normalizedStoredComments = Array.isArray(storedCommentsRaw)
    ? storedCommentsRaw.map(normalizeComment).filter(Boolean)
    : [];
  const commentSeed = mergeSeeds(normalizedStoredComments, commentsSeed, normalizeComment);
  const cartSeed = normalizeCart(storedCartRaw);
  const bookingSeed = Array.isArray(storedBookingsRaw)
    ? storedBookingsRaw.map(normalizeBooking).filter(Boolean)
    : [];
  const orderSeed = Array.isArray(storedOrdersRaw)
    ? storedOrdersRaw.map(normalizeOrder).filter(Boolean)
    : [];

  const workSeed = storedWorksRaw === null
    ? initialWorks.map(function (item) {
        return normalizeWork(item);
      }).filter(Boolean)
    : (Array.isArray(storedWorksRaw)
        ? storedWorksRaw.map(normalizeWork).filter(Boolean)
        : initialWorks.map(function (item) {
            return normalizeWork(item);
          }).filter(Boolean));

  const state = {
    route: 'home',
    selectedRegionId: regions[0] ? regions[0].id : '',
    mapZoom: 1,
    mapLayer: 'city',
    mapCenterX: SVG_WIDTH / 2,
    mapCenterY: SVG_HEIGHT / 2,
    mapCategory: 'all',
    regionProjectLimit: 30,
    regionProjectSignature: '',
    mapSuppressClick: false,
    mapPulseTimer: 0,
    mapHintTimer: 0,
    mapHintDismissed: false,
    favorites: { project: [], product: [], experience: [] },
    a11yLarge: false,
    shareHandledKey: '',
    publicConfig: null,
    publicDemoDismissed: false,
    demoSessionPending: false,
    accounts: accountSeed,
    sessionAccountId: sessionAccount ? sessionAccount.id : '',
    likedMap: likedMap,
    likedPosts: new Set(
      sessionAccount && Array.isArray(likedMap[sessionAccount.id])
        ? likedMap[sessionAccount.id]
        : []
    ),
    userPosts: postSeed,
    creatorApplications: applicationSeed,
    works: workSeed,
    comments: commentSeed,
    cart: cartSeed,
    bookings: bookingSeed,
    orders: orderSeed,
    userLocation: null,
    experienceInterest: 'all',
    experienceNear: false,
    locationRequesting: false,
    history: normalizeHistory(storedHistory),
    pageScroll: Object.create(null),
    initialised: false,
    sheetOpen: false,
    lastFocused: null,
    sheetCloseTimer: 0,
    toastTimer: 0,
    toastSeq: 0,
    versionClicks: 0,
    versionResetTimer: 0,
    auditUnlocked: false,
    auditTab: 'works',
    communityFilter: 'all',
    mallFilter: 'all',
    searchType: 'all',
    searchRegion: 'all',
    searchQuery: '',
    searchReturnRoute: 'home',
    loginReturnRoute: '',
    authIntent: null,
    loginCompleting: false,
    otpPhone: '',
    otpUntil: 0,
    otpTimer: 0,
    imageTokens: { post: 0, work: 0, portfolio: 0 },
    pendingPostImage: '',
    creatorImage: '',
    portfolioImage: '',
    creatorImageInitialized: false,
    mapChart: null,
    echartsReady: false,
    echartsRequested: false,
    mapResizeTimer: 0
  };

  function getCurrentUser() {
    if (!state.sessionAccountId) {
      return null;
    }
    return state.accounts.find(function (account) {
      return account.id === state.sessionAccountId;
    }) || null;
  }

  function isLoggedIn() {
    return Boolean(getCurrentUser());
  }

  function isCurrentUserCreator() {
    const user = getCurrentUser();
    return Boolean(user && user.isCreator);
  }

  function getCurrentRole() {
    const user = getCurrentUser();
    if (!user) {
      return 'guest';
    }
    if (API_MODE) {
      if (hasApiRole('moderator') || hasApiRole('admin')) {
        return 'operator';
      }
      return user.isCreator ? 'creator' : 'member';
    }
    if (state.auditUnlocked) {
      return 'operator';
    }
    return user.isCreator ? 'creator' : 'member';
  }

  function can(permission) {
    const permissions = ROLE_PERMISSIONS[getCurrentRole()] || [];
    return permissions.indexOf(permission) >= 0;
  }

  function roleLabel() {
    return ROLE_LABELS[getCurrentRole()] || ROLE_LABELS.guest;
  }

  function isVerifiedUser(user) {
    return Boolean(user && user.verificationStatus === 'verified');
  }

  function verificationLabel(user) {
    if (!user) {
      return '未登录';
    }
    if (user.verificationStatus === 'verified') {
      return '已实名';
    }
    if (user.verificationStatus === 'pending') {
      return '审核中';
    }
    return '未实名';
  }

  function getApplicationForUser(userId, includeAll) {
    if (!userId) {
      return null;
    }
    const matches = state.creatorApplications.filter(function (app) {
      return app.userId === userId && (includeAll || app.status !== 'withdrawn');
    });
    if (!matches.length) {
      return null;
    }
    return matches.sort(function (a, b) {
      return b.submittedAt - a.submittedAt;
    })[0];
  }

  // 每个演示账号独立点赞；v1 的全局数组不迁移，避免串号。
  (function cleanLiked() {
    const validIds = new Set();
    state.userPosts.forEach(function (post) {
      validIds.add(post.id);
    });
    basePosts.forEach(function (post) {
      if (post && post.id) {
        validIds.add(post.id);
      }
    });
    Object.keys(state.likedMap).forEach(function (accountId) {
      state.likedMap[accountId] = state.likedMap[accountId].filter(function (id) {
        return validIds.has(id);
      });
    });
    state.likedPosts.forEach(function (id) {
      if (!validIds.has(id)) {
        state.likedPosts.delete(id);
      }
    });
  })();

  // API 模式：服务端数据是唯一事实来源，localStorage 只作为缓存，不参与初始化写入。
  if (!API_MODE) {
    writeJSON(STORAGE.accounts, state.accounts);
    writeJSON(STORAGE.posts, state.userPosts);
    writeJSON(STORAGE.creatorApplications, state.creatorApplications);
    writeJSON(STORAGE.comments, state.comments);
    writeJSON(STORAGE.cart, state.cart);
    writeJSON(STORAGE.bookings, state.bookings);
    writeJSON(STORAGE.likedPosts, state.likedMap);
    if (storedSessionId && !sessionAccount) {
      writeJSON(STORAGE.session, '');
    }
    if (storedWorksRaw === null) {
      writeJSON(STORAGE.works, state.works);
    }
  }

  // API 模式：window.__GBA_BOOTSTRAP__ 是服务端唯一数据入口（契约 §7 / §9.2 第一行），
  // 在首次渲染前把服务端对象映射进内部 state；统一错误经 GBA_API.onError -> toast。
  if (API_MODE) {
    applyApiBootstrap(window.__GBA_BOOTSTRAP__ || {});
    api.onError(function (error) {
      showToast(error && error.message ? error.message : '与服务端通信失败，请稍后重试。', {
        warm: true,
        duration: 3200
      });
    });
  }

  /* ------------------------------------------------------------------------
     2. General utilities
     ------------------------------------------------------------------------ */
  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      };
      return map[char] || char;
    });
  }

  function escapeAttr(value) {
    return escapeHTML(value);
  }

  function nl2br(value) {
    return escapeHTML(value).replace(/\r?\n/g, '<br>');
  }

  function truncate(value, max) {
    const text = String(value || '');
    return text.length > max ? text.slice(0, max - 1) + '…' : text;
  }

  function uniqueId(prefix) {
    return prefix + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
  }

  function firstCharacter(value) {
    const chars = Array.from(String(value || '湾'));
    return chars.length ? chars[0] : '湾';
  }

  function icon(name, extraClass) {
    return '<svg class="icon ' + (extraClass || '') + '" aria-hidden="true"><use href="#icon-' +
      escapeAttr(name) + '"></use></svg>';
  }

  function getRegion(regionId) {
    return regions.find(function (region) {
      return region.id === regionId;
    }) || null;
  }

  function getRegionByName(name) {
    return regions.find(function (region) {
      return region.name === name;
    }) || null;
  }

  function getProject(projectId) {
    for (let i = 0; i < regions.length; i += 1) {
      const projects = Array.isArray(regions[i].projects) ? regions[i].projects : [];
      const project = projects.find(function (item) {
        return item.id === projectId;
      });
      if (project) {
        return { project: project, region: regions[i] };
      }
    }
    return null;
  }

  function getCreator(creatorId) {
    return creators.find(function (creator) {
      return creator.id === creatorId;
    }) || null;
  }

  function getCreatorForProject(project) {
    return project && project.creatorId ? getCreator(project.creatorId) : null;
  }

  function getProjectCreatorRelation(projectId) {
    const relations = Array.isArray(DATA.projectCreators) ? DATA.projectCreators : [];
    return relations.find(function (relation) {
      return relation.projectId === projectId;
    }) || null;
  }

  function getLatestWork(workId) {
    return latestWorks.find(function (work) {
      return work.id === workId;
    }) || null;
  }

  function getAllPosts() {
    // API 模式：服务端 feed 已包含种子内容，静态 basePosts 不再参与拼接。
    return state.userPosts.concat(API_MODE ? [] : basePosts).filter(function (post) {
      return post && typeof post === 'object' && post.id && post.content;
    });
  }

  function getPost(postId) {
    return getAllPosts().find(function (post) {
      return post.id === postId;
    }) || null;
  }

  function getPostLikes(post) {
    if (API_MODE) {
      // 服务端 likeCount 已是权威值（含本人点赞），本地只做乐观增减。
      const serverLikes = Number(post && post.likes);
      return Number.isFinite(serverLikes) && serverLikes >= 0 ? serverLikes : 0;
    }
    const base = Number(post && post.likes);
    const safeBase = Number.isFinite(base) && base >= 0 ? base : 0;
    let localLikes = 0;
    Object.keys(state.likedMap).forEach(function (accountId) {
      const ids = state.likedMap[accountId];
      if (Array.isArray(ids) && ids.indexOf(post.id) >= 0) {
        localLikes += 1;
      }
    });
    return safeBase + localLikes;
  }

  function toneClass(value) {
    return VALID_TONES.indexOf(value) >= 0 ? value : 'jade';
  }

  function avatarToneClass(value) {
    return VALID_AVATAR_TONES.indexOf(value) >= 0 ? value : 'jade';
  }

  function formatDateLabel(value) {
    const timestamp = validTimestamp(value);
    if (!timestamp) {
      return '';
    }
    const date = new Date(timestamp);
    const now = new Date();
    const sameDay =
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth() &&
      date.getDate() === now.getDate();
    if (sameDay) {
      return '今天';
    }
    return (date.getMonth() + 1) + ' 月 ' + date.getDate() + ' 日';
  }

  function formatDateTime(value) {
    const timestamp = validTimestamp(value);
    if (!timestamp) {
      return '';
    }
    const date = new Date(timestamp);
    return (date.getMonth() + 1) + ' 月 ' + date.getDate() + ' 日 ' +
      pad2(date.getHours()) + ':' + pad2(date.getMinutes());
  }

  function formatTimeAgo(value) {
    const timestamp = validTimestamp(value);
    if (!timestamp) {
      return '';
    }
    const diff = Date.now() - timestamp;
    if (diff < 60 * 1000) {
      return '刚刚';
    }
    if (diff < 60 * 60 * 1000) {
      return Math.max(1, Math.floor(diff / (60 * 1000))) + ' 分钟前';
    }
    if (diff < 24 * 60 * 60 * 1000) {
      return Math.floor(diff / (60 * 60 * 1000)) + ' 小时前';
    }
    if (diff < 7 * 24 * 60 * 60 * 1000) {
      return Math.floor(diff / (24 * 60 * 60 * 1000)) + ' 天前';
    }
    return formatDateLabel(timestamp);
  }

  function embeddedAssetUrl(value) {
    const key = String(value || '');
    const map = window.__HERITAGE_EMBEDDED_ASSETS__;
    if (map && typeof map === 'object' && typeof map[key] === 'string') {
      return map[key];
    }
    return key;
  }

  function safeImageUrl(value) {
    if (typeof value !== 'string') {
      return '';
    }
    const image = value.trim();
    if (!image) {
      return '';
    }
    const embedded = embeddedAssetUrl(image);
    if (embedded !== image && /^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(embedded)) {
      return embedded;
    }
    if (/^\/media\/[A-Za-z0-9._-]+$/.test(image)) {
      // 服务端上传媒体：/media/<id>（同源、无扩展名）；白名单逻辑不放宽其他路径。
      return image;
    }
    if (/^data:image\/(?:png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i.test(image)) {
      return image;
    }
    if (/^https?:\/\/[^\s"'<>]+$/i.test(image)) {
      return image;
    }
    if (
      !image.includes('..') &&
      /^(?:\.\/|\/)?[\w\-\u4e00-\u9fa5./% ]+\.(?:png|jpe?g|webp|gif|avif|svg)(?:\?[^\s"'<>]*)?$/i.test(image)
    ) {
      return image;
    }
    return '';
  }

  function artMarkup(item, options) {
    const data = item || {};
    const opts = options || {};
    const tone = toneClass(data.tone);
    const emoji = safeString(data.emoji, '✦').slice(0, 8);
    // v4.8：列表/卡片优先缩略图 imageThumb（详情仍用原图）；无缩略图时回退原图。
    const thumb = safeImageUrl(data.imageThumb);
    const originalImage = safeImageUrl(data.image);
    // standalone 单文件构建不内联 assets/thumbs（builder 已排除），单文件模式显式走原图。
    const useThumb = Boolean(opts.preferThumb && thumb && !window.HERITAGE_SINGLE_FILE);
    const image = useThumb ? thumb : originalImage;
    const fallbackAttr = useThumb && originalImage && originalImage !== thumb
      ? ' data-fallback-src="' + escapeAttr(originalImage) + '"'
      : '';
    const isEager = Boolean(opts.eager);
    const loadingAttr = isEager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
    const alt = safeString(opts.alt, safeString(data.name, safeString(data.title, '手作图片')));
    const caption = safeString(opts.label, safeString(data.imageCaption, safeString(data.category, '')));
    const tag = safeString(opts.tag);
    const safeAlt = escapeAttr(alt);
    const safeCaption = escapeHTML(caption);
    const safeTag = escapeHTML(tag);

    if (image) {
      // v4.4：内容图带真实宽高时写入 width/height（含 aspect-ratio 兜底），减少懒加载布局抖动。
      const imageWidth = Number(data.imageWidth);
      const imageHeight = Number(data.imageHeight);
      const sizeAttrs = imageWidth > 0 && imageHeight > 0
        ? ' width="' + Math.round(imageWidth) + '" height="' + Math.round(imageHeight) + '"' +
          ' style="aspect-ratio: ' + Math.round(imageWidth) + ' / ' + Math.round(imageHeight) + '"'
        : '';
      return (
        '<div class="visual visual--photo" role="img" aria-label="' + safeAlt + '">' +
          '<img src="' + escapeAttr(image) + '" alt="' + safeAlt + '" ' + loadingAttr + ' decoding="async"' + fallbackAttr + sizeAttrs + '>' +
          (caption ? '<span class="visual__cap">' + safeCaption + '</span>' : '') +
        '</div>'
      );
    }

    return (
      '<div class="visual visual--' + escapeAttr(tone) + '" role="img" aria-label="' + safeAlt + '的占位图">' +
        (tag ? '<span class="visual__tag">' + safeTag + '</span>' : '') +
        '<span class="visual__emoji" aria-hidden="true">' + escapeHTML(emoji) + '</span>' +
        (caption ? '<span class="visual__cap">' + safeCaption + '</span>' : '') +
      '</div>'
    );
  }

  /* ------------------------------------------------------------------------
     2.1 演示认证 / 会话 / 创作者身份
     ------------------------------------------------------------------------ */
  function saveAccounts() {
    return writeJSON(STORAGE.accounts, state.accounts);
  }

  function saveSession() {
    return writeJSON(STORAGE.session, state.sessionAccountId || '');
  }

  function normalizePhone(value) {
    return String(value || '')
      .replace(/\s+/g, '')
      .replace(/^\+?86/, '')
      .replace(/\D/g, '')
      .slice(0, 11);
  }

  function maskPhone(phone) {
    const rawPhone = String(phone || '');
    if (rawPhone.indexOf('*') >= 0) {
      // 服务端下发的脱敏手机号（如 138****0000）直接展示。
      return rawPhone;
    }
    const normalized = normalizePhone(phone);
    return normalized.length === 11
      ? normalized.slice(0, 3) + ' **** ' + normalized.slice(7)
      : '未绑定手机号';
  }

  function accountPhoneLabel(user) {
    if (!user) {
      return '未绑定手机号';
    }
    return maskPhone(user.maskedPhone || user.phone);
  }

  function providerLabel(provider) {
    if (provider === 'wechat') {
      return '微信授权';
    }
    if (provider === 'demo') {
      return '演示账号';
    }
    return '手机号';
  }

  function syncLikedSetForCurrentUser() {
    const user = getCurrentUser();
    state.likedPosts = new Set(
      user && Array.isArray(state.likedMap[user.id]) ? state.likedMap[user.id] : []
    );
  }

  function persistCurrentUserLikes() {
    const user = getCurrentUser();
    if (!user) {
      return false;
    }
    state.likedMap[user.id] = Array.from(state.likedPosts);
    return writeJSON(STORAGE.likedPosts, state.likedMap);
  }

  function createPhoneAccount(phone) {
    const newAccount = normalizeAccount({
      id: uniqueId('acct'),
      provider: 'phone',
      providerId: '+86' + phone,
      nickname: '手作人' + phone.slice(-4),
      avatar: '手',
      avatarTone: 'jade',
      phone: phone,
      bio: '',
      isCreator: false,
      createdAt: Date.now(),
      lastLoginAt: 0
    });
    if (newAccount) {
      state.accounts.push(newAccount);
      saveAccounts();
    }
    return newAccount;
  }

  function getOrCreatePhoneAccount(phone) {
    const normalized = normalizePhone(phone);
    const existing = state.accounts.find(function (account) {
      return account.provider === 'phone' && account.phone === normalized;
    });
    return existing || createPhoneAccount(normalized);
  }

  function getOrCreateWechatDemoAccount() {
    const existing = state.accounts.find(function (account) {
      return account.provider === 'wechat' && account.providerId === 'wechat-demo';
    });
    if (existing) {
      return existing;
    }
    const account = normalizeAccount({
      id: 'acct-wx-demo',
      provider: 'wechat',
      providerId: 'wechat-demo',
      nickname: '微信手作人',
      avatar: '微',
      avatarTone: 'moss',
      bio: '通过微信演示通道进入的湾区手作爱好者。',
      isCreator: false,
      isDemo: true,
      createdAt: Date.now(),
      lastLoginAt: 0
    });
    if (account) {
      state.accounts.push(account);
      saveAccounts();
    }
    return account;
  }

  function getLoginTarget() {
    return state.loginReturnRoute && state.loginReturnRoute !== 'login'
      ? state.loginReturnRoute
      : 'profile';
  }

  function openLoginForIntent(targetRoute, intent) {
    state.loginReturnRoute = targetRoute || state.route || 'profile';
    state.authIntent = intent || null;
    navigate('login');
  }

  function clearOtpTimer() {
    if (state.otpTimer) {
      window.clearInterval(state.otpTimer);
      state.otpTimer = 0;
    }
  }

  function startOtpCountdown() {
    clearOtpTimer();
    updateOtpButton();
    state.otpTimer = window.setInterval(function () {
      updateOtpButton();
    }, 1000);
  }

  function updateOtpButton() {
    const button = document.getElementById('sendCodeBtn');
    if (!button) {
      clearOtpTimer();
      return;
    }
    const remaining = Math.ceil((state.otpUntil - Date.now()) / 1000);
    if (remaining > 0) {
      button.disabled = true;
      button.textContent = remaining + 's 后重发';
    } else {
      button.disabled = false;
      button.textContent = state.otpPhone ? '重新获取' : '获取验证码';
      clearOtpTimer();
    }
  }

  function finishLogin(account) {
    if (!account) {
      return;
    }
    const target = getLoginTarget();
    const intent = state.authIntent;
    const accountRef = state.accounts.find(function (item) {
      return item.id === account.id;
    });
    if (accountRef) {
      accountRef.lastLoginAt = Date.now();
      saveAccounts();
    }
    state.sessionAccountId = account.id;
    saveSession();
    syncLikedSetForCurrentUser();
    clearOtpTimer();
    state.otpPhone = '';
    state.otpUntil = 0;
    state.loginReturnRoute = '';
    state.authIntent = null;
    state.loginCompleting = true;
    closeSheet({ restoreFocus: false });
    navigate(target);
    showToast('登录成功，欢迎回来，' + account.nickname + '。');
    if (intent) {
      window.setTimeout(function () {
        resumeAuthIntent(intent);
      }, 360);
    }
  }

  function resumeAuthIntent(intent) {
    if (!intent || !intent.type) {
      return;
    }
    if (intent.type === 'publish') {
      openPublishSheet();
      return;
    }
    if (intent.type === 'like' && intent.postId) {
      const buttons = Array.from(document.querySelectorAll('[data-like-post]'));
      const button = buttons.find(function (item) {
        return item.getAttribute('data-like-post') === intent.postId;
      });
      if (getPost(intent.postId)) {
        toggleLike(intent.postId, button || null);
      }
      return;
    }
    if (intent.type === 'workUpload' && isCurrentUserCreator()) {
      openWorkUploadSheet();
      return;
    }
    if (intent.type === 'booking' && intent.experienceId) {
      openExperienceDetail(intent.experienceId);
      return;
    }
    if (intent.type === 'comment' && intent.postId) {
      openPostDetail(intent.postId);
    }
    if (intent.type === 'checkout') {
      openCheckoutSheet();
    }
    if (intent.type === 'orders') {
      openOrdersSheet();
    }
    if (intent.type === 'verify') {
      openVerificationSheet();
    }
    if (intent.type === 'favorite' && intent.favoriteType && intent.favoriteId) {
      toggleFavorite(intent.favoriteType, intent.favoriteId, null);
    }
  }

  /* ------------------------------------------------------------------------
     2.2 图片来源与资料
     ------------------------------------------------------------------------ */
  function getImageCredit(imagePath) {
    const key = String(imagePath || '');
    if (!key) {
      return null;
    }
    const direct = photoCredits[key];
    if (direct) {
      return direct;
    }
    const match = Object.keys(photoCredits).find(function (path) {
      return path.split('/').pop() === key.split('/').pop();
    });
    return match ? photoCredits[match] : null;
  }

  function imageCreditMarkup(imagePath) {
    const credit = getImageCredit(imagePath);
    if (!credit) {
      return '';
    }
    return (
      '<p class="image-credit">图片：' +
        escapeHTML(credit.photographer) + ' / ' +
        escapeHTML(credit.license) +
        ' · ' + escapeHTML(credit.label || '示意图片') +
      '</p>'
    );
  }

  /* v4.4：全站计数/内容治理数值统一从 DATA 动态读取，避免写死 73/55/49/48。 */
  function toCount(value) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : 0;
  }

  function dataRegions() {
    return Array.isArray(DATA.regions) ? DATA.regions : [];
  }

  function dataProjectTotal() {
    return dataRegions().reduce(function (total, region) {
      return total + (region && Array.isArray(region.projects) ? region.projects.length : 0);
    }, 0);
  }

  function dataRegionCount() {
    return dataRegions().length;
  }

  function dataExperienceCount() {
    return Array.isArray(DATA.experiences) ? DATA.experiences.length : 0;
  }

  function dataCreatorCount() {
    return Array.isArray(DATA.creators) ? DATA.creators.length : 0;
  }

  function getMapLayerBadge(layer) {
    if (layer === 'projects') {
      return dataProjectTotal() + ' 项非遗项目';
    }
    if (layer === 'experiences') {
      return dataExperienceCount() + ' 场可预约体验';
    }
    if (layer === 'creators') {
      return dataCreatorCount() + ' 位传承人 / 主理人';
    }
    return dataRegionCount() + ' 城 · ' + dataProjectTotal() + ' 项非遗';
  }

  function refreshStaticMapBadge() {
    const badge = document.getElementById('mapLayerBadge');
    if (!badge) {
      return;
    }
    const layer = MAP_LAYERS[state.mapLayer] ? state.mapLayer : 'city';
    badge.innerHTML = '<i aria-hidden="true"></i>' + escapeHTML(getMapLayerBadge(layer));
  }

  function contentLibraryStats() {
    const library = DATA.contentLibrary && typeof DATA.contentLibrary === 'object' ? DATA.contentLibrary : null;
    if (!library || !Array.isArray(library.docs) || !library.docs.length) {
      return null;
    }
    return {
      library: library,
      docs: library.docs,
      totalEntries: toCount(library.totalEntries),
      newProjects: toCount(library.newProjects),
      enhancements: toCount(library.enhancements),
      note: safeString(library.note, ''),
      rights: library.rights && typeof library.rights === 'object' ? library.rights : {},
      batch: library.batchVerification && typeof library.batchVerification === 'object' ? library.batchVerification : {},
      relation: library.relationModel && typeof library.relationModel === 'object' ? library.relationModel : {},
      imageAudit: library.imageAudit && typeof library.imageAudit === 'object' ? library.imageAudit : {}
    };
  }

  function contentImageAuditText(imageAudit) {
    if (!imageAudit || typeof imageAudit !== 'object') {
      return '';
    }
    const total = toCount(imageAudit.total);
    if (!total) {
      return '';
    }
    // v4.4 新口径：withImage/document/missing/fabricated；v3.2 旧口径：direct/eventPoster/illustration/cropped。
    const withImage = toCount(imageAudit.withImage);
    if (withImage || imageAudit.missing !== undefined || imageAudit.fabricated !== undefined) {
      const parts = ['图片：' + total + ' 张审计'];
      parts.push('有图 ' + (withImage || Math.max(0, total - toCount(imageAudit.missing))));
      if (imageAudit.document !== undefined) {
        parts.push('文档图 ' + toCount(imageAudit.document));
      }
      if (imageAudit.externalLicensed !== undefined) {
        parts.push('外部授权 ' + toCount(imageAudit.externalLicensed));
      }
      if (imageAudit.missing !== undefined) {
        parts.push('缺失 ' + toCount(imageAudit.missing));
      }
      if (imageAudit.fabricated !== undefined) {
        parts.push('编造 ' + toCount(imageAudit.fabricated));
      }
      return parts.join(' · ');
    }
    const legacyParts = ['图片：' + total + ' 张逐项审图'];
    if (imageAudit.direct !== undefined) {
      legacyParts.push('实拍/资料 ' + toCount(imageAudit.direct));
    }
    if (imageAudit.eventPoster !== undefined) {
      legacyParts.push('活动海报 ' + toCount(imageAudit.eventPoster));
    }
    if (imageAudit.illustration !== undefined) {
      legacyParts.push('示意 ' + toCount(imageAudit.illustration));
    }
    if (imageAudit.cropped !== undefined) {
      legacyParts.push('裁切 ' + toCount(imageAudit.cropped));
    }
    return legacyParts.join(' · ');
  }

  function safeExternalUrl(value) {
    const url = safeString(value, '').trim();
    if (!url) {
      return '';
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return '';
      }
      return parsed.href;
    } catch (error) {
      return '';
    }
  }

  function contentSourceMarkup(project) {
    const source = project && project.source;
    const verification = project && project.verification;
    if (!source) {
      return '';
    }
    // v4.6：网络公开来源（source.type==='web'）走独立展示，不落到《用户提供资料》兜底。
    if (source.type === 'web') {
      const title = safeString(source.title || source.name || source.siteName || source.docTitle, '网络公开来源');
      const url = safeExternalUrl(source.url || source.sourceUrl || source.link || '');
      const baseNote = '网络公开来源，版权/肖像待核验';
      const extraNote = safeString(source.note, '');
      const note = extraNote && extraNote !== baseNote ? baseNote + ' · ' + extraNote : baseNote;
      return (
        '<p class="content-source content-source--web">' + icon('external', 'icon--small') +
          '<span>资料整理：网络公开来源《' + escapeHTML(title) + '》 · ' + escapeHTML(note) + '</span>' +
          (url
            ? '<a class="footer-link content-source-link" href="' + escapeAttr(url) +
              '" target="_blank" rel="noopener noreferrer">查看来源' + icon('external', 'icon--small') + '</a>'
            : '') +
        '</p>'
      );
    }
    const library = DATA.contentLibrary && typeof DATA.contentLibrary === 'object' ? DATA.contentLibrary : {};
    const fileName = source.fileName || project.contentDoc || '用户提供资料';
    const note = source.note || library.note || '项目批次、图片版权与事实细节待人工核验';
    const verificationText = verification
      ? (verification.official ? '批次已官方核验' : (verification.status === 'source-checked' ? '批次按用户文档核对 · 非官方' : '批次待核验'))
      : '批次待核验';
    return (
      '<p class="content-source">' + icon('shield', 'icon--small') +
        '<span>资料整理：用户提供《' + escapeHTML(fileName) + '》 · ' +
        '<b class="content-badge">' + escapeHTML(verificationText) + '</b> · ' +
        escapeHTML(note) + '</span></p>'
    );
  }

  function contentSourcesHTML() {
    const stats = contentLibraryStats();
    if (!stats) {
      return '';
    }
    const docs = stats.docs;
    const totalEntries = stats.totalEntries;
    const newProjects = stats.newProjects;
    const enhancements = stats.enhancements;
    const rights = stats.rights;
    const batch = stats.batch;
    const relation = stats.relation;
    const intro = totalEntries
      ? '用户提供 ' + docs.length + ' 份城市文档，两批累计整理 ' + totalEntries + ' 条项目记录：' +
        newProjects + ' 条新增，' + enhancements + ' 条与现有项目合并。项目批次按文档完成字段核对，未与官方名录逐条比对。'
      : '用户提供 ' + docs.length + ' 份城市文档，项目批次按文档完成字段核对，未与官方名录逐条比对。';
    const governance = [];
    governance.push('<span>素材：' + escapeHTML(rights.authorizedBy || '用户提供') + ' · 演示授权</span>');
    const checked = toCount(batch.checked);
    if (checked) {
      const officialChecked = toCount(batch.official);
      governance.push('<span>批次：' + checked + ' 条带来源项目已按文档核对 · 官方 ' +
        officialChecked + ' 条 · 记录共 ' + (totalEntries || checked) + ' 条</span>');
    }
    const relationTotal = toCount(relation.total);
    if (relationTotal) {
      governance.push('<span>关系：' + relationTotal + ' 条城市级主理人 · 个人确认 ' +
        toCount(relation.individualConfirmed) + ' / ' + relationTotal + '</span>');
    }
    const imageText = contentImageAuditText(stats.imageAudit);
    if (imageText) {
      governance.push('<span>' + escapeHTML(imageText) + '</span>');
    }
    const note = stats.note || rights.note || '';
    return (
      '<section class="source-content-library">' +
        '<h3>城市资料增量（两批）</h3>' +
        '<p>' + escapeHTML(intro) + '</p>' +
        '<div class="content-governance">' + governance.join('') + '</div>' +
        (note ? '<p class="content-governance-note">' + escapeHTML(note) + '</p>' : '') +
        '<ul>' + docs.map(function (doc) {
          return '<li><span>' + escapeHTML(doc.group || '') + '</span><strong>' +
            escapeHTML(doc.file || '') + '</strong></li>';
        }).join('') + '</ul>' +
      '</section>'
    );
  }

  function openSourcesSheet() {
    const credits = Object.keys(photoCredits).map(function (path) {
      const item = photoCredits[path];
      return (
        '<li class="source-item">' +
          '<div><strong>' + escapeHTML(item.photographer) + '</strong>' +
          '<span>' + escapeHTML(item.description) + ' · ' + escapeHTML(item.license) + '</span></div>' +
          '<a href="' + escapeAttr(item.source) + '" target="_blank" rel="noopener noreferrer" ' +
            'aria-label="查看图片原始出处">查看原图' + icon('external') + '</a>' +
        '</li>'
      );
    }).join('');
    const sources = heritageSources.map(function (source) {
      return (
        '<li class="source-item">' +
          '<div><strong>' + escapeHTML(source.name) + '</strong>' +
          '<span>' + escapeHTML(source.description) + '</span></div>' +
          '<a href="' + escapeAttr(source.url) + '" target="_blank" rel="noopener noreferrer" ' +
            'aria-label="打开' + escapeAttr(source.name) + '">访问' + icon('external') + '</a>' +
        '</li>'
      );
    }).join('');

    openSheet({
      eyebrow: 'SOURCES & CREDITS',
      title: '资料与图片来源',
      body:
        '<div class="source-intro">' +
          '非遗内容参考中国非物质文化遗产网、广东省文化和旅游厅、香港非物质文化遗产资料库及澳门文化遗产网的公开资料整理。' +
          '现有演示图来自 Pexels；2026-11 新增城市资料图由用户提供，版权与项目对应关系待人工核验，不声称官方认定。' +
        '</div>' +
        contentSourcesHTML() +
        '<div class="source-section"><h3>资料来源</h3><ul class="source-list">' + sources + '</ul></div>' +
        '<div class="source-section"><h3>图片署名（Pexels）</h3><ul class="source-list">' + credits + '</ul></div>' +
        '<button class="btn-primary" type="button" data-sheet-close>关闭</button>'
    });
  }

  function setPageHeader(route) {
    const meta = PAGE_META[route] || PAGE_META.home;
    els.headerKicker.textContent = meta.kicker;
    els.headerTitle.textContent = meta.title;
    els.headerSubtitle.textContent = meta.subtitle;
    const sealSpans = els.headerSeal.querySelectorAll('span');
    if (sealSpans[0]) {
      sealSpans[0].textContent = meta.seal[0];
    }
    if (sealSpans[1]) {
      sealSpans[1].textContent = meta.seal[1];
    }
    els.headerBack.hidden = FOCUS_ROUTES.indexOf(route) < 0;
    els.appShell.classList.toggle('audit-mode', route === 'audit');
    els.appShell.classList.toggle('focus-mode', FOCUS_ROUTES.indexOf(route) >= 0);
    document.title = route === 'home'
      ? '湾区非遗 · 让岭南手艺被更多人看见'
      : meta.doc + ' · 湾区非遗';
  }

  function setActiveTab(route) {
    const navRoute = route === 'search' || route === 'login' ? '' : route;
    els.tabs.forEach(function (tab) {
      const active = tab.getAttribute('data-route') === route;
      tab.classList.toggle('is-active', active);
      if (active) {
        tab.setAttribute('aria-current', 'page');
      } else {
        tab.removeAttribute('aria-current');
      }
    });
    els.desktopNavLinks.forEach(function (link) {
      const active = link.getAttribute('data-route') === navRoute;
      link.classList.toggle('is-active', active);
      if (active) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });
  }

  function clearToast() {
    state.toastSeq += 1;
    window.clearTimeout(state.toastTimer);
    if (els.toastRegion) {
      els.toastRegion.replaceChildren();
    }
  }

  function showToast(message, options) {
    if (!message || !els.toastRegion) {
      return;
    }
    const opts = options || {};
    state.toastSeq += 1;
    const seq = state.toastSeq;
    window.clearTimeout(state.toastTimer);

    const toast = document.createElement('div');
    toast.className = 'toast' + (opts.warm ? ' toast--warm' : '');
    toast.textContent = String(message);
    els.toastRegion.replaceChildren(toast);

    window.requestAnimationFrame(function () {
      if (seq === state.toastSeq) {
        toast.classList.add('is-visible');
      }
    });

    state.toastTimer = window.setTimeout(function () {
      if (seq !== state.toastSeq) {
        return;
      }
      toast.classList.remove('is-visible');
      window.setTimeout(function () {
        if (seq === state.toastSeq && toast.parentNode) {
          toast.parentNode.removeChild(toast);
        }
      }, 190);
    }, opts.duration || 2600);
  }

  async function copyText(text) {
    const value = String(text || '');
    if (!value) {
      return false;
    }
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch (error) {
      // 继续走兼容方案。
    }
    try {
      const area = document.createElement('textarea');
      area.value = value;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.left = '-9999px';
      area.style.top = '0';
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(area);
      return copied;
    } catch (error) {
      return false;
    }
  }

  function isWechatBrowser() {
    return /MicroMessenger/i.test(navigator.userAgent || '');
  }

  async function shareAppPage(title, text) {
    const shareData = {
      title: title || '湾区非遗',
      text: text || '逛地图、找材料包、预约一场周末手作。',
      url: window.location.href
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
    } catch (error) {
      if (error && error.name === 'AbortError') {
        return;
      }
    }
    const copied = await copyText(shareData.title + ' ' + shareData.url);
    showToast(copied
      ? '链接已复制，可粘贴到微信分享。'
      : '当前浏览器不支持自动分享，请复制地址栏链接。',
      copied ? {} : { warm: true });
  }

  /* ------------------------------------------------------------------------
     3. Bottom sheet
     ------------------------------------------------------------------------ */
  function setBackgroundInert(inert) {
    [els.appHeader, els.appMain, els.tabbar, els.communityFabs, els.mallFabs].forEach(function (element) {
      if (!element) {
        return;
      }
      if (inert) {
        element.setAttribute('inert', '');
      } else {
        element.removeAttribute('inert');
      }
    });
  }

  function openSheet(options) {
    const opts = options || {};
    window.clearTimeout(state.sheetCloseTimer);
    clearToast();

    if (!state.sheetOpen) {
      const active = document.activeElement;
      state.lastFocused = active && active !== document.body ? active : null;
    }

    els.sheetEyebrow.textContent = opts.eyebrow || '湾区非遗';
    els.sheetTitle.textContent = opts.title || '详情';
    els.sheetBody.innerHTML = opts.body || '';
    els.sheetBody.scrollTop = 0;
    els.sheetLayer.setAttribute('aria-hidden', 'false');
    els.sheetLayer.classList.add('is-open');
    els.appMain.classList.add('is-locked');
    setBackgroundInert(true);
    state.sheetOpen = true;

    window.requestAnimationFrame(function () {
      if (!state.sheetOpen) {
        return;
      }
      try {
        els.sheetPanel.focus({ preventScroll: true });
      } catch (error) {
        els.sheetPanel.focus();
      }
    });
  }

  function closeSheet(options) {
    if (!state.sheetOpen) {
      return;
    }
    stopSpeech();
    const opts = options || {};
    state.sheetOpen = false;
    els.sheetLayer.classList.remove('is-open');
    els.sheetLayer.setAttribute('aria-hidden', 'true');
    els.appMain.classList.remove('is-locked');
    setBackgroundInert(false);

    state.sheetCloseTimer = window.setTimeout(function () {
      if (!state.sheetOpen) {
        els.sheetBody.innerHTML = '';
      }
    }, 280);

    if (opts.restoreFocus !== false && state.lastFocused && state.lastFocused.isConnected) {
      try {
        state.lastFocused.focus({ preventScroll: true });
      } catch (error) {
        // 某些元素已不可聚焦时静默忽略。
      }
    }
    state.lastFocused = null;
  }

  function getSheetFocusable() {
    const selector = [
      'a[href]',
      'button:not([disabled])',
      'textarea:not([disabled])',
      'input:not([disabled]):not([type="hidden"])',
      'select:not([disabled])',
      '[tabindex]:not([tabindex="-1"])'
    ].join(',');
    return Array.from(els.sheetPanel.querySelectorAll(selector)).filter(function (element) {
      return !element.hasAttribute('hidden') && element.getClientRects().length > 0 && element.tabIndex >= 0;
    });
  }

  function handleSheetKeydown(event) {
    if (!state.sheetOpen) {
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSheet();
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }

    const focusable = getSheetFocusable();
    if (!focusable.length) {
      event.preventDefault();
      els.sheetPanel.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    const inside = els.sheetPanel.contains(active);

    if (!inside) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }

    if (event.shiftKey && (active === first || active === els.sheetPanel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ------------------------------------------------------------------------
     4. Image helpers
     ------------------------------------------------------------------------ */
  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !file.type || file.type.indexOf('image/') !== 0) {
        reject(new Error('invalid-type'));
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        reject(new Error('too-large'));
        return;
      }

      const reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('read-error'));
      };
      reader.onload = function () {
        const image = new Image();
        image.onerror = function () {
          reject(new Error('image-error'));
        };
        image.onload = function () {
          try {
            const maxEdge = 1100;
            const ratio = Math.min(1, maxEdge / Math.max(image.width || 1, image.height || 1));
            const width = Math.max(1, Math.round((image.width || 1) * ratio));
            const height = Math.max(1, Math.round((image.height || 1) * ratio));
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext('2d');
            if (!context) {
              reject(new Error('canvas-error'));
              return;
            }
            context.fillStyle = '#faf7f2';
            context.fillRect(0, 0, width, height);
            context.drawImage(image, 0, 0, width, height);
            const dataUrl = canvas.toDataURL('image/jpeg', 0.74);
            if (!dataUrl || dataUrl === 'data:,') {
              reject(new Error('encode-error'));
              return;
            }
            resolve(dataUrl);
          } catch (error) {
            reject(new Error('process-error'));
          }
        };
        image.src = String(reader.result);
      };
      reader.readAsDataURL(file);
    });
  }

  function setUploadPreview(preview, titleElement, nameElement, image, fileName) {
    if (!preview) {
      return;
    }
    preview.replaceChildren();
    if (image) {
      const img = document.createElement('img');
      img.src = image;
      img.alt = '已选择的图片预览';
      preview.appendChild(img);
      if (titleElement) {
        titleElement.textContent = '已选择本地图片';
      }
      if (nameElement) {
        nameElement.textContent = truncate(fileName || '图片已压缩，保存到本地演示数据', 46);
      }
    } else {
      preview.innerHTML = EMPTY_IMAGE_PLACEHOLDER;
      if (titleElement) {
        titleElement.textContent = '选择一张本地图片';
      }
      if (nameElement) {
        nameElement.textContent = 'JPG / PNG / WebP · 仅预览，不上传';
      }
    }
  }

  const IMAGE_FIELD_CONFIG = {
    post: {
      stateKey: 'pendingPostImage',
      inputId: 'postImageInput',
      previewId: 'postImagePreview',
      titleId: 'postImageTitle',
      nameId: 'postImageName',
      removeId: 'postImageRemove'
    },
    work: {
      stateKey: 'creatorImage',
      inputId: 'workImageInput',
      previewId: 'workImagePreview',
      titleId: 'workImageTitle',
      nameId: 'workImageName',
      removeId: 'workImageRemove'
    },
    portfolio: {
      stateKey: 'portfolioImage',
      inputId: 'portfolioImageInput',
      previewId: 'portfolioImagePreview',
      titleId: 'portfolioImageTitle',
      nameId: 'portfolioImageName',
      removeId: 'portfolioImageRemove'
    }
  };

  async function handleImageSelection(kind, file) {
    if (!file) {
      return;
    }
    if (isPublicDemo()) {
      showToast('公网演示版不开放上传。', { warm: true });
      return;
    }
    const config = IMAGE_FIELD_CONFIG[kind];
    if (!config) {
      return;
    }
    const input = document.getElementById(config.inputId);
    const preview = document.getElementById(config.previewId);
    const titleElement = document.getElementById(config.titleId);
    const nameElement = document.getElementById(config.nameId);
    const removeButton = document.getElementById(config.removeId);
    const token = state.imageTokens[kind] + 1;
    state.imageTokens[kind] = token;

    if (titleElement) {
      titleElement.textContent = '正在处理图片…';
    }
    if (nameElement) {
      nameElement.textContent = '压缩过程完全在浏览器本地完成';
    }

    try {
      const dataUrl = await compressImage(file);
      if (token !== state.imageTokens[kind]) {
        return;
      }
      state[config.stateKey] = dataUrl;
      setUploadPreview(preview, titleElement, nameElement, dataUrl, file.name);
      if (removeButton) {
        removeButton.hidden = false;
      }
    } catch (error) {
      if (token === state.imageTokens[kind]) {
        setUploadPreview(preview, titleElement, nameElement, '', '');
        if (removeButton) {
          removeButton.hidden = true;
        }
        showToast(
          error && error.message === 'too-large'
            ? '图片超过 10MB，请换一张小一点的图片。'
            : '图片读取失败，请尝试 JPG / PNG / WebP 格式。',
          { warm: true }
        );
      }
    } finally {
      if (input) {
        input.value = '';
      }
    }
  }

  function removeImage(kind) {
    const config = IMAGE_FIELD_CONFIG[kind];
    if (!config) {
      return;
    }
    state.imageTokens[kind] += 1;
    state[config.stateKey] = '';
    const input = document.getElementById(config.inputId);
    const preview = document.getElementById(config.previewId);
    const titleElement = document.getElementById(config.titleId);
    const nameElement = document.getElementById(config.nameId);
    const removeButton = document.getElementById(config.removeId);
    setUploadPreview(preview, titleElement, nameElement, '', '');
    if (removeButton) {
      removeButton.hidden = true;
    }
    if (input) {
      input.value = '';
    }
  }

  /* ------------------------------------------------------------------------
     5. Home renderers
     ------------------------------------------------------------------------ */
  function getSelectedRegion() {
    return getRegion(state.selectedRegionId) || regions[0] || null;
  }

  function renderRegionChips() {
    if (!els.regionChips) {
      return;
    }
    if (!regions.length) {
      els.regionChips.innerHTML = '<span class="section-note">暂无城市数据</span>';
      return;
    }
    els.regionChips.innerHTML = regions.map(function (region) {
      const active = region.id === state.selectedRegionId;
      return (
        '<button class="region-chip' + (active ? ' is-active' : '') + '" type="button" ' +
          'data-region-chip="' + escapeAttr(region.id) + '" aria-pressed="' + String(active) + '">' +
          escapeHTML(region.name) +
        '</button>'
      );
    }).join('');
  }

  /* ========================================================================
     v4.5 大数据量内容适配：级别规范化 / stub 展示 / 列表分页 / 图片兜底
     - 项目 140 → 约 700 后，单城最多约 130 项：城市项目列表按 30 条「加载更多」
     - 级别统一从 registry.level / level / heritageLevel / levelRaw 归一展示
     - 无图/缺简介的 stub 项目：占位而非破图，明确「介绍与图片待补充」
     ======================================================================== */
  const REGION_PROJECT_PAGE_SIZE = 30;
  const SEARCH_RESULT_RENDER_LIMIT = 60;

  function canonicalLevelLabel(value) {
    const text = safeString(value, '').trim();
    if (!text) {
      return '';
    }
    const codeMap = {
      national: '国家级',
      provincial: '省级',
      municipal: '市级',
      human: '人类非遗',
      hk: '香港',
      mo: '澳门',
      '国家级': '国家级',
      '省级': '省级',
      '市级': '市级',
      '人类非遗': '人类非遗',
      '香港': '香港',
      '澳门': '澳门',
      'district': '区级',
      '区级': '区级'
    };
    if (codeMap[text]) {
      return codeMap[text];
    }
    if (/人类非遗|人类非物质文化遗产/.test(text)) {
      return '人类非遗';
    }
    if (/香港/.test(text)) {
      return '香港';
    }
    if (/澳门/.test(text)) {
      return '澳门';
    }
    if (/国家级/.test(text)) {
      return /扩展/.test(text) ? '国家级（扩展）' : '国家级';
    }
    if (/省级/.test(text)) {
      return '省级';
    }
    if (/市级/.test(text)) {
      return '市级';
    }
    if (/区级/.test(text)) {
      return '区级';
    }
    return text;
  }

  function projectLevelLabel(project) {
    if (!project || typeof project !== 'object') {
      return '';
    }
    const registry = project.registry && typeof project.registry === 'object' ? project.registry : {};
    const candidates = [registry.level, project.level, project.heritageLevel, project.levelRaw];
    for (let index = 0; index < candidates.length; index += 1) {
      const label = canonicalLevelLabel(candidates[index]);
      if (label) {
        return label;
      }
    }
    return '';
  }

  function projectLevelSummary(project) {
    const label = projectLevelLabel(project);
    if (!label) {
      return '';
    }
    const registry = project && project.registry && typeof project.registry === 'object' ? project.registry : {};
    const year = Number(registry.year);
    return year > 0 ? label + ' · ' + year : label;
  }

  function projectDisplayName(project) {
    const displayName = safeString(project && project.displayName, '').trim();
    return displayName || safeString(project && project.name, '非遗项目');
  }

  function projectIsStub(project) {
    return Boolean(project && project.content && project.content.status === 'stub');
  }

  function projectIntroText(project) {
    const intro = safeString(project && project.intro, '');
    if (intro) {
      return intro;
    }
    return projectIsStub(project) ? '官方名录条目，介绍与图片待补充。' : '简介待补充。';
  }

  function projectDetailText(project) {
    const detail = safeString(project && project.detail, '');
    if (detail) {
      return detail;
    }
    return projectIsStub(project) ? '该条目已进入官方名录，详细介绍与配图正在整理。' : '详细介绍待补充。';
  }
  // v5.1：详情文本按需加载（首屏只传 lite 数据，点开项目时再取 data.details.js / 内嵌 JSON）。
  let projectDetailLoadPromise = null;
  let projectDetailRegionLoads = Object.create(null);

  function applyProjectDetails(details) {
    if (!details || typeof details !== 'object') return false;
    let applied = 0;
    for (let i = 0; i < regions.length; i += 1) {
      const projects = Array.isArray(regions[i].projects) ? regions[i].projects : [];
      for (let j = 0; j < projects.length; j += 1) {
        const project = projects[j];
        const detail = details[project.id];
        if (typeof detail === 'string' && detail) {
          project.detail = detail;
          delete project.detailPending;
          applied += 1;
        }
      }
    }
    return applied > 0;
  }

  function embeddedProjectDetails() {
    const node = document.getElementById('heritageDetailJson');
    if (!node) return null;
    try {
      return JSON.parse(node.textContent || '{}');
    } catch (error) {
      return null;
    }
  }

  function detailScriptQuery() {
    const scripts = document.querySelectorAll('script[src*="data.lite.js"]');
    if (!scripts.length) return '';
    const match = String(scripts[0].getAttribute('src') || '').match(/\?v=[^&\s]+/);
    return match ? match[0] : '';
  }

  // 按城市懒加载详情：v5.1 起详情拆成 data.details.<region>.js（每城约 10-40KB），
  // 点开项目只加载该城；standalone 内嵌全量 JSON，一次性解析。
  function ensureProjectDetails(regionId) {
    const embedded = embeddedProjectDetails();
    if (embedded) {
      const ok = applyProjectDetails(embedded);
      window.__heritageDetailsLoaded = true;
      return Promise.resolve(ok);
    }
    if (window.__heritageDetailsLoaded) return Promise.resolve(true);
    const safeRegion = String(regionId || '').replace(/[^a-z0-9-]/gi, '');
    if (!safeRegion) return Promise.resolve(false);
    if (projectDetailRegionLoads[safeRegion]) return projectDetailRegionLoads[safeRegion];
    projectDetailRegionLoads[safeRegion] = new Promise(function (resolve) {
      const script = document.createElement('script');
      script.src = './data.details.' + safeRegion + '.js' + detailScriptQuery();
      script.async = true;
      script.onload = function () {
        resolve(applyProjectDetails(window.__HERITAGE_DETAILS__ || {}));
      };
      script.onerror = function () {
        delete projectDetailRegionLoads[safeRegion];
        resolve(false);
      };
      document.head.appendChild(script);
    });
    return projectDetailRegionLoads[safeRegion];
  }

  function scheduleDetailsPrefetch(regionId) {
    if (!regionId) return;
    if (navigator.connection && (navigator.connection.saveData || /(^|-)2g$/.test(navigator.connection.effectiveType || ''))) return;
    const run = function () {
      ensureProjectDetails(regionId).catch(function () {});
    };
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(run, { timeout: 5000 });
    } else {
      window.setTimeout(run, 1500);
    }
  }

  function registryInfoMarkup(project) {
    const registry = project && project.registry && typeof project.registry === 'object' ? project.registry : null;
    if (!registry) {
      return '';
    }
    const parts = [];
    if (registry.officialId) {
      parts.push('名录编号 ' + registry.officialId);
    }
    if (registry.batch) {
      parts.push(registry.batch);
    }
    if (registry.year) {
      parts.push(String(registry.year) + ' 年');
    }
    const stub = projectIsStub(project);
    const link = registry.sourceUrl
      ? '<a class="footer-link registry-source-link" href="' + escapeAttr(registry.sourceUrl) +
        '" target="_blank" rel="noopener noreferrer">官方来源' + icon('external', 'icon--small') + '</a>'
      : '';
    return (
      '<p class="registry-source">' + icon('shield', 'icon--small') +
        '<span>官方名录' + (parts.length ? '：' + escapeHTML(parts.join(' · ')) : '') +
          (stub ? ' · 介绍与图片待补充' : '') + '</span>' + link + '</p>'
    );
  }

  function regionProjectListFooterHTML(projects, renderedCount) {
    if (!projects.length || renderedCount >= projects.length) {
      return projects.length > REGION_PROJECT_PAGE_SIZE
        ? '<p class="section-note region-list-note">已显示全部 ' + projects.length + ' 项</p>'
        : '';
    }
    return (
      '<div class="region-list-more">' +
        '<button class="btn-secondary" type="button" data-load-more-projects>' +
          '加载更多（已显示 ' + renderedCount + ' / ' + projects.length + ' 项）' +
        '</button>' +
      '</div>'
    );
  }

  function renderRegionProjectList(region, projects) {
    if (!els.regionProjectList) {
      return;
    }
    if (!projects.length) {
      els.regionProjectList.innerHTML =
        '<div class="empty-state"><span class="empty-state-icon" aria-hidden="true">✦</span><strong>' +
          ((region && Array.isArray(region.projects) && region.projects.length) ? '这个类别下暂无项目' : '项目资料正在整理') +
          '</strong><p>' +
          ((region && Array.isArray(region.projects) && region.projects.length)
            ? '点地图上方的「全部」清除筛选，或切换城市看看。'
            : '换一座城市看看，或稍后再来。') +
          '</p></div>';
      return;
    }
    const limit = Math.min(projects.length, Math.max(REGION_PROJECT_PAGE_SIZE, Number(state.regionProjectLimit) || REGION_PROJECT_PAGE_SIZE));
    state.regionProjectLimit = limit;
    els.regionProjectList.innerHTML = projects.slice(0, limit).map(function (project, index) {
      return projectCardHTML(project, region, index);
    }).join('') + regionProjectListFooterHTML(projects, limit);
  }

  function loadMoreRegionProjects() {
    const region = getSelectedRegion();
    if (!region || !els.regionProjectList) {
      return;
    }
    const projects = getFilteredRegionProjects(region);
    const rendered = els.regionProjectList.querySelectorAll('.project-card').length;
    if (rendered >= projects.length) {
      return;
    }
    const nextLimit = Math.min(projects.length, rendered + REGION_PROJECT_PAGE_SIZE);
    state.regionProjectLimit = nextLimit;
    const wrapper = document.createElement('div');
    wrapper.innerHTML = projects.slice(rendered, nextLimit).map(function (project, index) {
      return projectCardHTML(project, region, rendered + index);
    }).join('');
    const footer = els.regionProjectList.querySelector('.region-list-more') || els.regionProjectList.querySelector('.region-list-note');
    if (footer) {
      footer.remove();
    }
    while (wrapper.firstChild) {
      els.regionProjectList.appendChild(wrapper.firstChild);
    }
    els.regionProjectList.insertAdjacentHTML('beforeend', regionProjectListFooterHTML(projects, nextLimit));
  }

  function applyBrokenImageFallback(image) {
    if (!image || image.tagName !== 'IMG') {
      return;
    }
    // v4.8：缩略图失败时优先回退到原图（每张只回退一次）。
    const fallbackSrc = image.getAttribute('data-fallback-src');
    if (fallbackSrc && image.getAttribute('data-fallback-used') !== '1') {
      image.setAttribute('data-fallback-used', '1');
      image.setAttribute('src', fallbackSrc);
      return;
    }
    const wrap = image.closest('.visual--photo');
    if (!wrap || wrap.getAttribute('data-fallback-applied') === '1') {
      return;
    }
    wrap.setAttribute('data-fallback-applied', '1');
    image.remove();
    const fallback = document.createElement('span');
    fallback.className = 'visual__emoji';
    fallback.setAttribute('aria-hidden', 'true');
    fallback.textContent = '✦';
    const caption = document.createElement('span');
    caption.className = 'visual__cap';
    caption.textContent = '图片待补充';
    wrap.appendChild(fallback);
    wrap.appendChild(caption);
    wrap.setAttribute('aria-label', '图片待补充');
  }

  function bindImageFallback() {
    document.addEventListener('error', function (event) {
      applyBrokenImageFallback(event.target);
    }, true);
    document.querySelectorAll('.visual--photo img').forEach(function (image) {
      if (image.complete && image.naturalWidth === 0) {
        applyBrokenImageFallback(image);
      }
    });
  }
  function projectCardHTML(project, region, index) {
    const stub = projectIsStub(project);
    const displayName = projectDisplayName(project);
    const cardIndex = Number.isFinite(Number(index)) ? Number(index) : 0;
    const levelSummary = projectLevelSummary(project);
    // v4.7 bugfix：图片标签已显示类别，正文只显示级别，避免「传统舞蹈」重复出现。
    const categoryLine = levelSummary
      ? levelSummary + (stub ? ' · 资料待补充' : '')
      : '资料待补充';
    return (
      '<article class="project-card' + (stub ? ' project-card--stub' : '') + '">' +
        '<div class="project-media">' +
          artMarkup(project, {
            alt: displayName,
            preferThumb: true,
            eager: false,
            label: stub && !safeImageUrl(project.image) ? '资料待补充' : project.category,
            tag: region.name
          }) +
          favoriteButtonHTML('project', project.id, displayName, 'favorite-button--card') +
        '</div>' +
        '<div class="project-body">' +
          '<span class="project-category">' + escapeHTML(categoryLine) + '</span>' +
          '<h3 class="project-name">' + escapeHTML(displayName) + '</h3>' +
          '<p class="project-intro">' + escapeHTML(projectIntroText(project)) + '</p>' +
          '<button class="project-action" type="button" data-project-detail="' +
            escapeAttr(project.id) + '" aria-label="查看' + escapeAttr(displayName) + '详情">' +
            '查看详情' + icon('arrow-right', 'icon--small') +
          '</button>' +
        '</div>' +
      '</article>'
    );
  }

  function renderRegionContent() {
    const region = getSelectedRegion();
    if (!region) {
      return;
    }
    const allProjects = Array.isArray(region.projects) ? region.projects : [];
    const projects = allProjects.filter(projectMatchesMapCategory);
    const countLabel = projects.length + ' 项';

    if (els.mapSelectedName) {
      els.mapSelectedName.textContent = region.name;
    }
    if (els.mapSelectedMeta) {
      els.mapSelectedMeta.textContent = countLabel + '非遗';
    }
    if (els.mapSelectedEn) {
      els.mapSelectedEn.textContent = region.en || '';
    }
    if (els.mapSelectedTagline) {
      els.mapSelectedTagline.textContent = region.tagline || '';
    }
    const coordsElement = document.querySelector('[data-map-coords]');
    if (coordsElement) {
      const geoCity = getGeoCityModel(region.id);
      coordsElement.textContent = geoCity && Array.isArray(geoCity.lngLat) && geoCity.lngLat.length >= 2
        ? formatCoordsText(geoCity.lngLat)
        : '';
    }
    if (els.mapSelectedIndex) {
      const index = regions.findIndex(function (item) {
        return item.id === region.id;
      });
      els.mapSelectedIndex.textContent = String(index + 1).padStart(2, '0');
    }
    if (els.regionName) {
      els.regionName.textContent = region.name;
    }
    if (els.regionCount) {
      els.regionCount.textContent = countLabel;
    }
    if (els.regionTagline) {
      els.regionTagline.textContent = region.tagline || '';
    }
    const listSignature = region.id + '|' + state.mapCategory;
    if (state.regionProjectSignature !== listSignature) {
      state.regionProjectSignature = listSignature;
      state.regionProjectLimit = REGION_PROJECT_PAGE_SIZE;
    }
    if (els.regionProjectList) {
      renderRegionProjectList(region, projects);
    }
  }

  function renderLatestWorks() {
    if (!els.latestScroller) {
      return;
    }
    els.latestScroller.innerHTML = latestWorks.map(function (work, index) {
      const number = String(index + 1).padStart(2, '0');
      return (
        '<button class="latest-card" type="button" data-latest-id="' + escapeAttr(work.id) + '" ' +
          'aria-label="查看作品：' + escapeAttr(work.title) + '">' +
          '<div class="latest-cover">' +
            artMarkup(work, {
              alt: work.title,
              label: '手作记录',
              tag: work.region
            }) +
            '<span class="latest-index" aria-hidden="true">' + number + '</span>' +
          '</div>' +
          '<div class="latest-body">' +
            '<div class="latest-topline">' +
              '<span class="latest-tag">' + escapeHTML(work.tag) + '</span>' +
              '<span class="latest-creator">' + escapeHTML(work.creator) + ' · ' + escapeHTML(work.region) + '</span>' +
            '</div>' +
            '<h3 class="latest-title">' + escapeHTML(work.title) + '</h3>' +
            '<p class="latest-intro">' + escapeHTML(work.intro) + '</p>' +
          '</div>' +
        '</button>'
      );
    }).join('');
  }

  function selectRegion(regionId) {
    const region = getRegion(regionId);
    if (!region) {
      return;
    }
    state.selectedRegionId = region.id;
    renderRegionChips();
    renderRegionContent();
    refreshMapSelection();
    centerMapOnRegion(region);

    const activeChip = els.regionChips ? els.regionChips.querySelector('.region-chip.is-active') : null;
    if (activeChip && els.regionChips) {
      const targetLeft = activeChip.offsetLeft -
        Math.max(0, (els.regionChips.clientWidth - activeChip.offsetWidth) / 2);
      els.regionChips.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
    }
  }

  function updateMapSelectionOnFallback() {
    if (!els.mapCanvas) {
      return;
    }
    const groups = els.mapCanvas.querySelectorAll('[data-map-region]');
    groups.forEach(function (group) {
      const selected = group.getAttribute('data-map-region') === state.selectedRegionId;
      group.classList.toggle('is-selected', selected);
      group.setAttribute('aria-pressed', String(selected));
    });
  }

  function refreshMapSelection() {
    if (state.mapChart) {
      try {
        state.mapChart.setOption(buildMapOption(), true);
      } catch (error) {
        // 图表更新失败时保留当前 SVG 轮廓，避免页面中断。
      }
    } else {
      // 重建 SVG 才能同步选中的光环、英文名和图层顺序。
      buildFallbackMap();
    }
  }

  /* ========================================================================
     v4.1 地图交互（A1/A2/A3）：viewBox 平移缩放，不重建 DOM
     - 拖拽平移 / 滚轮缩放（锚点）/ 双指捏合 / 双击放大 / 按钮与复位
     - 键盘方向键平移、+/- 缩放、0 复位；aria-live 播报
     - 项目层类别筛选（state.mapCategory）；「在地图上查看」联动
     ======================================================================== */
  const MAP_MIN_ZOOM = 1;
  const MAP_MAX_ZOOM = 3;

  function clampMapNumber(value, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) {
      return min;
    }
    return Math.max(min, Math.min(max, number));
  }

  function getMapSvg() {
    if (!els.mapCanvas) {
      return null;
    }
    return els.mapCanvas.querySelector('svg.map-svg');
  }

  function getMapViewData() {
    const level = clampMapNumber(state.mapZoom, MAP_MIN_ZOOM, MAP_MAX_ZOOM);
    const width = SVG_WIDTH / level;
    const height = SVG_HEIGHT / level;
    let cx = Number(state.mapCenterX);
    let cy = Number(state.mapCenterY);
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) {
      cx = SVG_WIDTH / 2;
      cy = SVG_HEIGHT / 2;
    }
    cx = Math.max(width / 2, Math.min(SVG_WIDTH - width / 2, cx));
    cy = Math.max(height / 2, Math.min(SVG_HEIGHT - height / 2, cy));
    return {
      level: Math.round(level * 100) / 100,
      width: width,
      height: height,
      cx: cx,
      cy: cy,
      x: cx - width / 2,
      y: cy - height / 2
    };
  }

  function getMapViewBox() {
    const view = getMapViewData();
    return view.x + ' ' + view.y + ' ' + view.width + ' ' + view.height;
  }

  function updateMapScaleIndicator() {
    const view = getMapViewData();
    document.querySelectorAll('[data-map-scale]').forEach(function (element) {
      element.textContent = view.level.toFixed(1) + '×';
    });
  }

  function updateMapZoomButtons() {
    const view = getMapViewData();
    document.querySelectorAll('[data-map-zoom-in]').forEach(function (button) {
      button.disabled = view.level >= MAP_MAX_ZOOM;
    });
    document.querySelectorAll('[data-map-zoom-out]').forEach(function (button) {
      button.disabled = view.level <= MAP_MIN_ZOOM;
    });
    document.querySelectorAll('[data-map-zoom-reset]').forEach(function (button) {
      const isReset = view.level <= MAP_MIN_ZOOM + 0.001 &&
        Math.abs(view.cx - SVG_WIDTH / 2) < 1 &&
        Math.abs(view.cy - SVG_HEIGHT / 2) < 1;
      button.disabled = isReset;
    });
  }

  function announceMap(message) {
    const live = document.getElementById('mapLive') ||
      document.querySelector('[data-map-live]') ||
      document.querySelector('.map-stage [aria-live="polite"]');
    if (!live || !message) {
      return;
    }
    live.textContent = '';
    window.setTimeout(function () {
      live.textContent = message;
    }, 30);
  }

  function dismissMapHint() {
    const hint = document.querySelector('[data-map-hint]');
    if (!hint || hint.classList.contains('is-hidden')) {
      return;
    }
    hint.classList.add('is-hidden');
    state.mapHintDismissed = true;
  }

  function scheduleMapHint() {
    const hint = document.querySelector('[data-map-hint]');
    if (!hint) {
      return;
    }
    window.clearTimeout(state.mapHintTimer);
    state.mapHintTimer = window.setTimeout(function () {
      dismissMapHint();
    }, 5000);
  }

  function applyMapView() {
    const svg = getMapSvg();
    if (!svg) {
      return;
    }
    const view = getMapViewData();
    state.mapZoom = view.level;
    state.mapCenterX = view.cx;
    state.mapCenterY = view.cy;
    svg.setAttribute('viewBox', view.x + ' ' + view.y + ' ' + view.width + ' ' + view.height);
    updateMapScaleIndicator();
    updateMapZoomButtons();
    updateMapScalebar();
  }

  function setMapView(level, cx, cy) {
    const nextLevel = clampMapNumber(level, MAP_MIN_ZOOM, MAP_MAX_ZOOM);
    const width = SVG_WIDTH / nextLevel;
    const height = SVG_HEIGHT / nextLevel;
    const current = getMapViewData();
    const safeCx = Number.isFinite(Number(cx)) ? Number(cx) : current.cx;
    const safeCy = Number.isFinite(Number(cy)) ? Number(cy) : current.cy;
    state.mapZoom = nextLevel;
    state.mapCenterX = Math.max(width / 2, Math.min(SVG_WIDTH - width / 2, safeCx));
    state.mapCenterY = Math.max(height / 2, Math.min(SVG_HEIGHT - height / 2, safeCy));
    applyMapView();
  }

  function clientToMapPoint(clientX, clientY) {
    const svg = getMapSvg();
    if (!svg) {
      return null;
    }
    try {
      if (typeof svg.getScreenCTM === 'function' && typeof window.DOMPoint === 'function') {
        const matrix = svg.getScreenCTM();
        if (matrix) {
          return new window.DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
        }
      }
    } catch (error) {
      // 回退到 rect 比例换算。
    }
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return null;
    }
    const view = getMapViewData();
    return {
      x: view.x + ((clientX - rect.left) / rect.width) * view.width,
      y: view.y + ((clientY - rect.top) / rect.height) * view.height
    };
  }

  function zoomMapAtPoint(clientX, clientY, targetLevel) {
    const level = clampMapNumber(targetLevel, MAP_MIN_ZOOM, MAP_MAX_ZOOM);
    const point = clientToMapPoint(clientX, clientY);
    const view = getMapViewData();
    if (!point) {
      setMapView(level, view.cx, view.cy);
      return;
    }
    const fx = (point.x - view.x) / view.width;
    const fy = (point.y - view.y) / view.height;
    const width = SVG_WIDTH / level;
    const height = SVG_HEIGHT / level;
    setMapView(level, point.x - (fx - 0.5) * width, point.y - (fy - 0.5) * height);
  }

  function zoomMapByStep(delta) {
    const view = getMapViewData();
    const next = clampMapNumber(Math.round((view.level + delta) * 10) / 10, MAP_MIN_ZOOM, MAP_MAX_ZOOM);
    if (next === view.level) {
      return;
    }
    setMapView(next, view.cx, view.cy);
    announceMap('地图已' + (next > view.level ? '放大' : '缩小') + '到 ' + next.toFixed(1) + ' 倍');
  }

  function panMapByUnits(dx, dy) {
    const view = getMapViewData();
    setMapView(view.level, view.cx + dx, view.cy + dy);
  }

  function panMapByPixels(dxPx, dyPx) {
    const svg = getMapSvg();
    const view = getMapViewData();
    if (!svg) {
      return;
    }
    const widthPx = Math.max(1, svg.clientWidth || svg.getBoundingClientRect().width);
    const heightPx = Math.max(1, svg.clientHeight || svg.getBoundingClientRect().height);
    setMapView(view.level, view.cx - dxPx * (view.width / widthPx), view.cy - dyPx * (view.height / heightPx));
  }

  function resetMapView(withAnnounce) {
    state.mapZoom = MAP_MIN_ZOOM;
    state.mapCenterX = SVG_WIDTH / 2;
    state.mapCenterY = SVG_HEIGHT / 2;
    applyMapView();
    dismissMapHint();
    if (withAnnounce !== false) {
      announceMap('地图已复位到全图 1.0 倍');
    }
  }

  function centerMapOnRegion(region) {
    if (!region || !Array.isArray(region.labelPos)) {
      return;
    }
    const view = getMapViewData();
    if (view.level <= MAP_MIN_ZOOM + 0.001) {
      return;
    }
    const cx = Number(region.labelPos[0]);
    const cy = Number(region.labelPos[1]);
    if (Number.isFinite(cx) && Number.isFinite(cy)) {
      setMapView(view.level, cx, cy);
    }
  }

  function getMapCategoryList() {
    const counts = Object.create(null);
    regions.forEach(function (region) {
      (Array.isArray(region.projects) ? region.projects : []).forEach(function (project) {
        const category = safeString(project.category);
        if (!category) {
          return;
        }
        counts[category] = (counts[category] || 0) + 1;
      });
    });
    return Object.keys(counts).map(function (category) {
      return { category: category, count: counts[category] };
    }).sort(function (a, b) {
      return b.count - a.count || String(a.category).localeCompare(String(b.category), 'zh-Hans-CN');
    });
  }

  function projectMatchesMapCategory(project) {
    return state.mapCategory === 'all' || (project && project.category === state.mapCategory);
  }

  function getFilteredRegionProjects(region) {
    const projects = region && Array.isArray(region.projects) ? region.projects : [];
    return projects.filter(projectMatchesMapCategory);
  }

  function getFilteredProjectTotal() {
    return regions.reduce(function (sum, region) {
      return sum + getFilteredRegionProjects(region).length;
    }, 0);
  }

  function renderMapCategories() {
    const container = document.getElementById('mapCategories');
    if (!container) {
      return;
    }
    const show = state.mapLayer === 'projects';
    container.hidden = !show;
    if (!show) {
      container.innerHTML = '';
      return;
    }
    const categories = getMapCategoryList();
    const total = getFilteredProjectTotal();
    let markup = '<span class="map-categories-label">类别</span>' +
      '<button class="map-category' + (state.mapCategory === 'all' ? ' is-active' : '') + '" ' +
        'type="button" data-map-category="all" aria-pressed="' + String(state.mapCategory === 'all') + '">' +
        '全部 <em>' + total + '</em></button>';
    markup += categories.map(function (item) {
      const active = state.mapCategory === item.category;
      return '<button class="map-category' + (active ? ' is-active' : '') + '" type="button" ' +
        'data-map-category="' + escapeAttr(item.category) + '" aria-pressed="' + String(active) + '">' +
        escapeHTML(item.category) + ' <em>' + item.count + '</em></button>';
    }).join('');
    if (state.mapCategory !== 'all') {
      markup += '<span class="map-categories-state">筛选中：' + escapeHTML(state.mapCategory) + '</span>';
    }
    container.innerHTML = markup;
  }

  function setMapCategory(category) {
    const next = category === 'all' ? 'all' : safeString(category);
    state.mapCategory = next || 'all';
    if (state.mapLayer !== 'projects') {
      state.mapLayer = 'projects';
    }
    buildFallbackMap();
    renderRegionContent();
    announceMap(next === 'all'
      ? '已清除类别筛选，显示全部项目'
      : '已筛选类别：' + next + '，共 ' + getFilteredProjectTotal() + ' 个项目');
  }

  function bindMapGestures() {
    if (!els.mapCanvas || els.mapCanvas.dataset.gesturesBound === '1') {
      return;
    }
    els.mapCanvas.dataset.gesturesBound = '1';
    const pointers = new Map();
    let drag = null;
    let pinch = null;

    function pointerList() {
      return Array.from(pointers.keys()).map(function (pointerId) {
        return pointers.get(pointerId);
      });
    }

    function onPointerDown(event) {
      if (event.pointerType === 'mouse' && event.button !== 0) {
        return;
      }
      const target = event.target instanceof Element ? event.target : null;
      if (target && target.closest('[data-map-zoom-in],[data-map-zoom-out],[data-map-zoom-reset]')) {
        return;
      }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      dismissMapHint();
      if (pointers.size === 1) {
        drag = {
          id: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          lastX: event.clientX,
          lastY: event.clientY,
          moved: false
        };
        pinch = null;
      } else if (pointers.size === 2) {
        const list = pointerList();
        pinch = {
          distance: Math.max(1, Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y)),
          zoom: getMapViewData().level
        };
        drag = null;
      }
    }

    function onPointerMove(event) {
      if (!pointers.has(event.pointerId)) {
        return;
      }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pinch && pointers.size >= 2) {
        const list = pointerList();
        const distance = Math.max(1, Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y));
        const midX = (list[0].x + list[1].x) / 2;
        const midY = (list[0].y + list[1].y) / 2;
        zoomMapAtPoint(midX, midY, pinch.zoom * (distance / pinch.distance));
        if (event.cancelable) {
          event.preventDefault();
        }
        return;
      }
      if (!drag || drag.id !== event.pointerId) {
        return;
      }
      const dx = event.clientX - drag.lastX;
      const dy = event.clientY - drag.lastY;
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
      if (!drag.moved) {
        if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) {
          return;
        }
        drag.moved = true;
        els.mapCanvas.classList.add('is-panning');
        // 确认是拖动后才捕获指针：普通点击/点标记不捕获，保证 click 目标仍是标记本身。
        try {
          els.mapCanvas.setPointerCapture(event.pointerId);
        } catch (error) {
          // 捕获失败时仍可拖动（指针在画布内移动时事件会冒泡到容器）。
        }
      }
      if (getMapViewData().level <= MAP_MIN_ZOOM + 0.001) {
        notifyMapFullViewPanHint();
        if (event.cancelable) {
          event.preventDefault();
        }
        return;
      }
      panMapByPixels(dx, dy);
      if (event.cancelable) {
        event.preventDefault();
      }
    }

    function onPointerEnd(event) {
      if (!pointers.has(event.pointerId)) {
        return;
      }
      pointers.delete(event.pointerId);
      try {
        els.mapCanvas.releasePointerCapture(event.pointerId);
      } catch (error) {
        // 忽略释放失败。
      }
      if (pinch && pointers.size < 2) {
        pinch = null;
        if (pointers.size === 1) {
          const remainingId = Array.from(pointers.keys())[0];
          const remaining = pointers.get(remainingId);
          drag = {
            id: remainingId,
            startX: remaining.x,
            startY: remaining.y,
            lastX: remaining.x,
            lastY: remaining.y,
            moved: true
          };
        }
      }
      if (pointers.size === 0) {
        if (drag && drag.moved) {
          state.mapSuppressClick = true;
          window.setTimeout(function () {
            state.mapSuppressClick = false;
          }, 380);
          announceMap('地图已平移');
        }
        els.mapCanvas.classList.remove('is-panning');
        drag = null;
      }
    }

    els.mapCanvas.addEventListener('pointerdown', onPointerDown);
    els.mapCanvas.addEventListener('pointermove', onPointerMove, { passive: false });
    els.mapCanvas.addEventListener('pointerup', onPointerEnd);
    els.mapCanvas.addEventListener('pointercancel', onPointerEnd);
    els.mapCanvas.addEventListener('wheel', function (event) {
      event.preventDefault();
      dismissMapHint();
      const factor = event.deltaY < 0 ? 1.12 : (1 / 1.12);
      const view = getMapViewData();
      const next = Math.round(view.level * factor * 100) / 100;
      zoomMapAtPoint(event.clientX, event.clientY, next);
      announceMap('地图缩放 ' + getMapViewData().level.toFixed(1) + ' 倍');
    }, { passive: false });
    els.mapCanvas.addEventListener('dblclick', function (event) {
      event.preventDefault();
      dismissMapHint();
      const view = getMapViewData();
      const next = Math.min(MAP_MAX_ZOOM, Math.round((view.level * 1.5) * 10) / 10);
      zoomMapAtPoint(event.clientX, event.clientY, next);
      announceMap('地图已放大到 ' + getMapViewData().level.toFixed(1) + ' 倍');
    });
    els.mapCanvas.addEventListener('click', function (event) {
      if (!state.mapSuppressClick) {
        return;
      }
      state.mapSuppressClick = false;
      event.preventDefault();
      event.stopPropagation();
    }, true);
  }

  function notifyMapFullViewPanHint() {
    const now = Date.now();
    if (state.mapFullViewHintAt && now - state.mapFullViewHintAt < 4000) {
      return;
    }
    state.mapFullViewHintAt = now;
    announceMap('地图当前为全图 1.0 倍，先放大后再平移');
    showToast('地图已全图显示，先放大（+）再拖动。');
  }

  function handleMapKeydown(event) {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || !target.closest('#heritageMap')) {
      return false;
    }
    const key = event.key;
    const step = 20;
    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      dismissMapHint();
      if (getMapViewData().level <= MAP_MIN_ZOOM + 0.001) {
        notifyMapFullViewPanHint();
        return true;
      }
      if (key === 'ArrowLeft') {
        panMapByUnits(-step, 0);
      } else if (key === 'ArrowRight') {
        panMapByUnits(step, 0);
      } else if (key === 'ArrowUp') {
        panMapByUnits(0, -step);
      } else {
        panMapByUnits(0, step);
      }
      announceMap('地图已平移');
      return true;
    }
    if (key === '+' || key === '=') {
      event.preventDefault();
      dismissMapHint();
      zoomMapByStep(0.2);
      return true;
    }
    if (key === '-' || key === '_') {
      event.preventDefault();
      dismissMapHint();
      zoomMapByStep(-0.2);
      return true;
    }
    if (key === '0') {
      event.preventDefault();
      dismissMapHint();
      resetMapView();
      return true;
    }
    return false;
  }

  function pulseMapProject(projectId) {
    if (!els.mapCanvas) {
      return;
    }
    const marker = els.mapCanvas.querySelector('[data-map-project="' + projectId + '"]');
    if (!marker) {
      return;
    }
    window.clearTimeout(state.mapPulseTimer);
    marker.classList.add('is-pulse');
    state.mapPulseTimer = window.setTimeout(function () {
      marker.classList.remove('is-pulse');
    }, 2200);
  }

  function focusProjectOnMap(projectId) {
    const found = getProject(projectId);
    if (!found) {
      showToast('项目不存在，无法在地图上定位。', { warm: true });
      return;
    }
    const project = found.project;
    const region = found.region;
    state.mapCategory = 'all';
    state.mapLayer = 'projects';
    state.selectedRegionId = region.id;
    closeSheet({ restoreFocus: false });
    if (state.route !== 'home') {
      navigate('home');
    }
    window.setTimeout(function () {
      renderRegionChips();
      renderRegionContent();
      buildFallbackMap();
      const point = getProjectMapPoint(project.id, region);
      setMapView(2, point.x, point.y);
      pulseMapProject(project.id);
      // API 模式路由同步可能重建地图 DOM，延迟补一次脉冲保证 2s 高亮可见。
      window.setTimeout(function () {
        if (state.route === 'home' && state.mapLayer === 'projects') {
          pulseMapProject(project.id);
        }
      }, 700);
      announceMap('已在地图上定位：' + projectDisplayName(project));
      const mapSection = document.querySelector('.map-section');
      if (mapSection) {
        scrollMainToElement(mapSection, 8);
      }
      showToast('已在地图上定位：' + projectDisplayName(project));
    }, 80);
  }
  /* ========================================================================
     v4.2 真实地理地图渲染（geo-data.js / Web Mercator / 真实行政边界）
     - 海面 + 背景陆域 + 11 城真实多边形 + 经纬网格 + 比例尺 + 版权口径
     - 标记全部使用真实投影坐标（项目点为城市中心级示意扇形）
     ======================================================================== */
  function getGeoRenderModel() {
    if (GEO_DATA && Array.isArray(GEO_DATA.cities) && GEO_DATA.cities.length) {
      return {
        hasGeo: true,
        cities: GEO_DATA.cities,
        context: Array.isArray(GEO_DATA.context) ? GEO_DATA.context : []
      };
    }
    // 降级：geo-data.js 未加载时退回 v4.1 手绘轮廓，保证页面不空白。
    const cities = regions.map(function (region) {
      const labelPos = Array.isArray(region.labelPos) ? region.labelPos : [SVG_WIDTH / 2, SVG_HEIGHT / 2];
      const geo = region.geo && typeof region.geo === 'object' ? region.geo : {};
      return {
        id: region.id,
        name: region.name,
        center: [Number(labelPos[0]) || SVG_WIDTH / 2, Number(labelPos[1]) || SVG_HEIGHT / 2],
        lngLat: [Number(geo.lng) || 0, Number(geo.lat) || 0],
        d: region.path || '',
        labelOffset: [0, -12]
      };
    });
    return { hasGeo: false, cities: cities, context: [] };
  }

  function getGeoCityModel(regionId) {
    const model = getGeoRenderModel();
    return model.cities.find(function (city) {
      return city.id === regionId;
    }) || null;
  }

  function getCityCenterPoint(region) {
    if (!region) {
      return { x: SVG_WIDTH / 2, y: SVG_HEIGHT / 2, lngLat: [0, 0] };
    }
    const city = getGeoCityModel(region.id);
    if (city && Array.isArray(city.center)) {
      return {
        x: Number(city.center[0]) || SVG_WIDTH / 2,
        y: Number(city.center[1]) || SVG_HEIGHT / 2,
        lngLat: Array.isArray(city.lngLat) ? city.lngLat : [0, 0]
      };
    }
    const labelPos = Array.isArray(region.labelPos) ? region.labelPos : [SVG_WIDTH / 2, SVG_HEIGHT / 2];
    const geo = region.geo && typeof region.geo === 'object' ? region.geo : {};
    return {
      x: Number(labelPos[0]) || SVG_WIDTH / 2,
      y: Number(labelPos[1]) || SVG_HEIGHT / 2,
      lngLat: [Number(geo.lng) || 0, Number(geo.lat) || 0]
    };
  }

  function geoToMapXY(lng, lat) {
    const proj = GEO_PROJ;
    const safeLng = Number(lng);
    const safeLat = Number(lat);
    if (!proj || !Number.isFinite(safeLng) || !Number.isFinite(safeLat)) {
      return null;
    }
    const mercY = Math.log(Math.tan(Math.PI / 4 + (safeLat * Math.PI) / 360)) * 180 / Math.PI;
    return [
      (safeLng - proj.minLng) * proj.scale,
      (proj.mercMaxY - mercY) * proj.scale
    ];
  }

  function mapXYToLngLat(x, y) {
    const proj = GEO_PROJ;
    if (!proj) {
      return [0, 0];
    }
    const lng = proj.minLng + Number(x) / proj.scale;
    const mercY = proj.mercMaxY - Number(y) / proj.scale;
    const lat = (2 * Math.atan(Math.exp(mercY * Math.PI / 180)) - Math.PI / 2) * 180 / Math.PI;
    return [lng, lat];
  }

  function formatLngLatAttr(lngLat) {
    if (!Array.isArray(lngLat) || lngLat.length < 2) {
      return '';
    }
    return Number(lngLat[0]).toFixed(4) + ',' + Number(lngLat[1]).toFixed(4);
  }

  function formatCoordsText(lngLat) {
    if (!Array.isArray(lngLat) || lngLat.length < 2) {
      return '';
    }
    return Number(lngLat[0]).toFixed(2) + '°E · ' + Number(lngLat[1]).toFixed(2) + '°N';
  }

  function mercYOfLat(lat) {
    return Math.log(Math.tan(Math.PI / 4 + (Number(lat) * Math.PI) / 360)) * 180 / Math.PI;
  }

  function latOfMercY(mercY) {
    return (2 * Math.atan(Math.exp(Number(mercY) * Math.PI / 180)) - Math.PI / 2) * 180 / Math.PI;
  }

  function getGeoBounds() {
    const proj = GEO_PROJ;
    if (proj && Number.isFinite(Number(proj.minLng)) && Number.isFinite(Number(proj.maxLng))) {
      const minLat = Number.isFinite(Number(proj.mercMinY)) ? latOfMercY(proj.mercMinY) : 21.4;
      const maxLat = Number.isFinite(Number(proj.mercMaxY)) ? latOfMercY(proj.mercMaxY) : 24.6;
      return { minLng: Number(proj.minLng), maxLng: Number(proj.maxLng), minLat: minLat, maxLat: maxLat };
    }
    return { minLng: 111, maxLng: 116, minLat: 21.4, maxLat: 24.6 };
  }

  function getMapKmPerViewPx() {
    const bounds = getGeoBounds();
    const midLat = (bounds.minLat + bounds.maxLat) / 2;
    const scale = GEO_PROJ && Number(GEO_PROJ.scale) > 0 ? Number(GEO_PROJ.scale) : 81.28;
    return (111.32 * Math.cos((midLat * Math.PI) / 180)) / scale;
  }

  function buildMapGraticule() {
    const proj = GEO_PROJ;
    if (!proj) {
      return '<g data-map-graticule class="map-graticule"></g>';
    }
    const bounds = getGeoBounds();
    const parts = [];
    const lngStep = 0.5;
    const latStep = 0.5;
    const startLng = Math.ceil(bounds.minLng / lngStep) * lngStep;
    const startLat = Math.ceil(bounds.minLat / latStep) * latStep;
    for (let lng = startLng; lng <= bounds.maxLng + 0.0001; lng += lngStep) {
      const x = (lng - proj.minLng) * proj.scale;
      parts.push('<line class="map-graticule-line" x1="' + x.toFixed(2) + '" y1="0" x2="' + x.toFixed(2) + '" y2="' + SVG_HEIGHT + '"></line>');
      if (Math.abs(lng - Math.round(lng)) < 0.0001) {
        parts.push('<text class="map-graticule-label" x="' + x.toFixed(2) + '" y="' + (SVG_HEIGHT - 3) + '" text-anchor="middle">' +
          Math.round(lng) + '°E</text>');
      }
    }
    for (let lat = startLat; lat <= bounds.maxLat + 0.0001; lat += latStep) {
      const y = (proj.mercMaxY - mercYOfLat(lat)) * proj.scale;
      if (y < -4 || y > SVG_HEIGHT + 4) {
        continue;
      }
      parts.push('<line class="map-graticule-line" x1="0" y1="' + y.toFixed(2) + '" x2="' + SVG_WIDTH + '" y2="' + y.toFixed(2) + '"></line>');
      if (Math.abs(lat - Math.round(lat)) < 0.0001) {
        parts.push('<text class="map-graticule-label" x="4" y="' + (y - 2.2).toFixed(2) + '">' +
          Math.round(lat) + '°N</text>');
      }
    }
    return '<g data-map-graticule class="map-graticule" aria-hidden="true">' + parts.join('') + '</g>';
  }

  function updateMapScalebar() {
    const bar = document.querySelector('[data-map-scalebar-bar]');
    const label = document.querySelector('[data-map-scalebar-label]');
    const svg = getMapSvg();
    if (!bar || !label || !svg) {
      return;
    }
    const km = 100;
    const kmPerViewPx = getMapKmPerViewPx();
    const view = getMapViewData();
    const svgWidthCss = svg.getBoundingClientRect().width || svg.clientWidth || 0;
    const cssPerView = svgWidthCss > 0 && view.width > 0 ? svgWidthCss / view.width : 1;
    const cssPx = Math.max(18, Math.min(220, km / kmPerViewPx * cssPerView));
    bar.style.width = cssPx.toFixed(1) + 'px';
    bar.setAttribute('data-km', String(km));
    label.textContent = km + ' km';
  }

  // 城市标签避让：labelOffset 为初值，再做贪心碰撞消解，保证 375px 下 11 城标签不互相压字。
  function layoutCityLabels(cities) {
    const labels = cities.map(function (city) {
      const name = safeString(city.name);
      const labelOffset = Array.isArray(city.labelOffset) ? city.labelOffset : [0, -12];
      const width = Math.max(18, name.length * 7.2 + 6);
      const height = 12;
      const center = Array.isArray(city.center) ? city.center : [SVG_WIDTH / 2, SVG_HEIGHT / 2];
      const lx = (Number(center[0]) || SVG_WIDTH / 2) + (Number(labelOffset[0]) || 0);
      const ly = (Number(center[1]) || SVG_HEIGHT / 2) + (Number(labelOffset[1]) || -12);
      return { id: city.id, name: name, width: width, height: height, lx: lx, ly: ly };
    });
    const minX = 5;
    const maxX = SVG_WIDTH - 5;
    const minY = 5;
    const maxY = SVG_HEIGHT - 18;
    function boxOf(label) {
      return {
        x: label.lx - label.width / 2,
        y: label.ly - label.height / 2,
        w: label.width,
        h: label.height
      };
    }
    function overlap(a, b) {
      const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      return overlapX > 1 && overlapY > 1;
    }
    for (let iteration = 0; iteration < 60; iteration += 1) {
      let moved = false;
      for (let i = 0; i < labels.length; i += 1) {
        for (let j = i + 1; j < labels.length; j += 1) {
          const a = labels[i];
          const b = labels[j];
          if (!overlap(boxOf(a), boxOf(b))) {
            continue;
          }
          // 移动二者中更靠下的标签（或按 id 稳定排序决定），上下交替寻找空位。
          const moveFirst = a.ly > b.ly;
          const mover = moveFirst ? a : b;
          const other = moveFirst ? b : a;
          const dirs = [1, -1];
          let placed = false;
          for (let d = 0; d < dirs.length && !placed; d += 1) {
            const candidateLy = mover.ly + dirs[d] * (mover.height + 4);
            const previousLy = mover.ly;
            mover.ly = candidateLy;
            const inBounds = candidateLy - mover.height / 2 >= minY && candidateLy + mover.height / 2 <= maxY;
            if (inBounds && !overlap(boxOf(mover), boxOf(other))) {
              placed = true;
            } else {
              mover.ly = previousLy;
            }
          }
          if (!placed) {
            // 上下都不行时做水平微调（±14px），仍保持与锚点有关联。
            const previousLx = mover.lx;
            mover.lx = previousLx + (mover.lx >= other.lx ? 14 : -14);
            if (!overlap(boxOf(mover), boxOf(other))) {
              placed = true;
            } else {
              mover.lx = previousLx;
              mover.ly = Math.max(minY, Math.min(maxY, mover.ly + (mover.ly >= other.ly ? 1 : -1) * (mover.height + 4)));
            }
          }
          moved = true;
        }
      }
      if (!moved) {
        break;
      }
    }
    labels.forEach(function (label) {
      const halfWidth = label.width / 2;
      label.lx = Math.max(minX + halfWidth, Math.min(maxX - halfWidth, label.lx));
      label.ly = Math.max(minY + label.height / 2, Math.min(maxY - label.height / 2, label.ly));
    });
    const map = Object.create(null);
    labels.forEach(function (label) {
      map[label.id] = label;
    });
    return map;
  }

  function getProjectFanOffset(index, count) {
    function ringPoint(position, total, radius, phase) {
      const angle = -Math.PI / 2 + phase + (position * Math.PI * 2) / Math.max(1, total);
      return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * 0.8 };
    }
    if (count <= 6) {
      return ringPoint(index, count, 14, 0);
    }
    if (count <= 8) {
      return ringPoint(index, count, 18, 0);
    }
    // v4.5：大数据量（最多约 130 项）用黄金角螺旋铺开，避免所有点叠在一圈。
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const maxRadius = count <= 20 ? 22 : Math.min(34, 20 + Math.sqrt(count) * 1.2);
    const minRadius = 10;
    const radius = minRadius + Math.sqrt((index + 0.5) / count) * (maxRadius - minRadius);
    const angle = index * goldenAngle;
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius * 0.82 };
  }

  function getProjectMapPoint(projectId, region) {
    const center = getCityCenterPoint(region);
    const projects = getFilteredRegionProjects(region);
    const index = projects.findIndex(function (project) {
      return project.id === projectId;
    });
    if (index < 0 || projects.length <= 1) {
      return { x: center.x, y: center.y };
    }
    const offset = getProjectFanOffset(index, projects.length);
    return { x: center.x + offset.x, y: center.y + offset.y };
  }

  function buildFallbackMap() {
    if (!els.mapCanvas) {
      return;
    }
    const selectedRegion = getSelectedRegion();
    const selectedCityId = selectedRegion ? selectedRegion.id : '';
    const viewBox = getMapViewBox();
    const layer = MAP_LAYERS[state.mapLayer] ? state.mapLayer : 'city';
    const model = getGeoRenderModel();
    const cityColors = ['#cfe2b9', '#d8e6c0', '#c7ddb3', '#d3e3bd', '#cbe0b7', '#dce8c6', '#c9deb4', '#d5e4bf', '#cde1b8', '#d9e6c3', '#c8ddb2'];
    const selectedFill = '#e8c39f';

    const seaBase =
      '<rect class="map-sea-base" x="0" y="0" width="' + SVG_WIDTH + '" height="' + SVG_HEIGHT + '" fill="url(#map-geo-sea)"></rect>';
    const contextShapes = (model.context || []).map(function (item) {
      return '<path class="map-context-shape" data-map-context d="' + escapeAttr(item.d || '') + '"></path>';
    }).join('');
    const cityShapes = model.cities.map(function (city, index) {
      const selected = city.id === selectedCityId;
      return '<path class="map-city-shape' + (selected ? ' is-selected' : '') + '" ' +
        'data-map-city-shape data-city-id="' + escapeAttr(city.id) + '" ' +
        'd="' + escapeAttr(city.d || '') + '" ' +
        'fill="' + (selected ? selectedFill : cityColors[index % cityColors.length]) + '"></path>';
    }).join('');
    const graticule = buildMapGraticule();
    const cityLabels = layoutCityLabels(model.cities);

    function cityMarker(city) {
      const selected = city.id === selectedCityId;
      const label = cityLabels[city.id] || {
        lx: Number(city.center[0]) || SVG_WIDTH / 2,
        ly: (Number(city.center[1]) || SVG_HEIGHT / 2) - 12,
        width: Math.max(24, safeString(city.name).length * 8.4 + 10)
      };
      const lx = label.lx;
      const ly = label.ly;
      const name = safeString(city.name);
      const labelWidth = label.width;
      const lngLat = Array.isArray(city.lngLat) ? city.lngLat : [0, 0];
      const coords = formatLngLatAttr(lngLat);
      const coordsText = formatCoordsText(lngLat);
      return (
        '<g class="map-marker map-geo-city' + (selected ? ' is-selected' : '') + '" ' +
          'data-map-region="' + escapeAttr(city.id) + '" data-city-id="' + escapeAttr(city.id) + '" ' +
          'data-lnglat="' + escapeAttr(coords) + '" role="button" tabindex="0" ' +
          'aria-label="查看' + escapeAttr(name) + '的非遗项目（' + escapeAttr(coordsText) + '）" ' +
          'aria-pressed="' + String(selected) + '" ' +
          'transform="translate(' + Number(city.center[0]).toFixed(2) + ' ' + Number(city.center[1]).toFixed(2) + ')">' +
          (selected ? '<circle class="map-selected-orbit" cx="0" cy="0" r="12.8"></circle>' : '') +
          '<circle class="marker-pin" r="' + (selected ? 5.8 : 4.4) + '"></circle>' +
          '<circle class="marker-core" r="' + (selected ? 1.9 : 1.3) + '"></circle>' +
          '<title>' + escapeHTML(name + ' · ' + coordsText) + '</title>' +
        '</g>'
      );
    }

    function cityLabelMarkup(city) {
      const label = cityLabels[city.id];
      if (!label) {
        return '';
      }
      const selected = city.id === selectedCityId;
      const coordsText = formatCoordsText(Array.isArray(city.lngLat) ? city.lngLat : [0, 0]);
      return '<g class="map-city-label' + (selected ? ' is-selected' : '') + '" aria-hidden="true">' +
        '<rect class="marker-label-bg" x="' + (label.lx - label.width / 2).toFixed(1) + '" y="' + (label.ly - label.height / 2).toFixed(1) +
          '" width="' + label.width.toFixed(1) + '" height="' + label.height + '" rx="6"></rect>' +
        '<text class="marker-label-text" x="' + label.lx.toFixed(1) + '" y="' + (label.ly + 2.3).toFixed(1) + '">' +
          escapeHTML(city.name) + '</text>' +
        '<title>' + escapeHTML(city.name + ' · ' + coordsText) + '</title>' +
      '</g>';
    }

    let layerMarkers = '';
    if (layer === 'city') {
      layerMarkers = model.cities.map(cityMarker).join('') + model.cities.map(cityLabelMarkup).join('');
    } else if (layer === 'projects') {
      const projectMarkers = [];
      model.cities.forEach(function (city) {
        const region = getRegion(city.id);
        if (!region) {
          return;
        }
        const projects = getFilteredRegionProjects(region);
        if (!projects.length) {
          return;
        }
        const center = getCityCenterPoint(region);
        const cityLngLat = Array.isArray(city.lngLat) ? city.lngLat : center.lngLat;
        const cityCoords = formatLngLatAttr(cityLngLat);
        const cityCoordsText = formatCoordsText(cityLngLat);
        if (city.id !== selectedCityId) {
          projectMarkers.push(
            '<g class="map-data-marker map-project-cluster" data-map-project-cluster="' + escapeAttr(city.id) + '" ' +
              'data-city-id="' + escapeAttr(city.id) + '" ' +
              'data-lnglat="' + escapeAttr(cityCoords) + '" role="button" tabindex="0" ' +
              'aria-label="展开' + escapeAttr(city.name) + '的' + projects.length + '个非遗项目（' + escapeAttr(cityCoordsText) + '）" ' +
              'transform="translate(' + center.x.toFixed(2) + ' ' + center.y.toFixed(2) + ')">' +
              '<title>' + escapeHTML(city.name + ' · ' + projects.length + ' 项 · ' + cityCoordsText) + '</title>' +
              '<circle class="map-cluster-halo" r="10"></circle>' +
              '<circle class="map-cluster-dot" r="7.4"></circle>' +
              '<text class="map-cluster-count" y="2.3">' + projects.length + '</text>' +
              '<rect class="map-cluster-label-bg" x="-18" y="10" width="36" height="12" rx="6"></rect>' +
              '<text class="map-cluster-label" y="16.9">' + escapeHTML(city.name) + '</text>' +
            '</g>'
          );
          return;
        }
        const denseCluster = projects.length > 40;
        projects.forEach(function (project, index) {
          const offset = getProjectFanOffset(index, projects.length);
          const x = center.x + offset.x;
          const y = center.y + offset.y;
          // 项目数据只有城市中心级坐标：data-lnglat 用真实城市中心，渲染位置为示意扇形（距中心 5–30px）。
          const pointCoords = cityCoords;
          projectMarkers.push(
            '<g class="map-data-marker map-project-marker is-selected-city" ' +
              'data-map-project="' + escapeAttr(project.id) + '" data-lnglat="' + escapeAttr(pointCoords) + '" ' +
              'role="button" tabindex="0" ' +
              'aria-label="打开非遗项目' + escapeAttr(projectDisplayName(project)) + '（示意位置，' + escapeAttr(cityCoordsText) + '附近）" ' +
              'transform="translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ')">' +
              '<title>' + escapeHTML(projectDisplayName(project) + ' · 分布示意 · 城市中心 ' + cityCoordsText) + '</title>' +
              '<circle class="map-project-halo" r="' + (denseCluster ? 4.2 : 6) + '"></circle>' +
              '<circle class="map-project-dot" r="' + (denseCluster ? 2.4 : 3.7) + '"></circle>' +
            '</g>'
          );
        });
      });
      layerMarkers = projectMarkers.join('');
    } else if (layer === 'experiences') {
      layerMarkers = experiences.map(function (experience) {
        const region = getRegion(experience.regionId);
        const center = getCityCenterPoint(region);
        const geo = experience.geo && typeof experience.geo === 'object'
          ? geoToMapXY(experience.geo.lng, experience.geo.lat)
          : null;
        const x = geo ? geo[0] : center.x;
        const y = geo ? geo[1] : center.y;
        const lngLat = geo ? mapXYToLngLat(x, y) : center.lngLat;
        const coords = formatLngLatAttr(lngLat);
        const coordsText = formatCoordsText(lngLat);
        const label = experience.category + '课';
        return (
          '<g class="map-data-marker map-experience-marker" data-map-experience="' + escapeAttr(experience.id) + '" ' +
            'data-lnglat="' + escapeAttr(coords) + '" role="button" tabindex="0" ' +
            'aria-label="查看体验' + escapeAttr(experience.title) + '（' + escapeAttr(coordsText) + '）" ' +
            'transform="translate(' + x.toFixed(2) + ' ' + y.toFixed(2) + ')">' +
            '<title>' + escapeHTML(experience.title + ' · ' + coordsText) + '</title>' +
            '<circle class="map-experience-halo" r="9"></circle>' +
            '<circle class="map-experience-dot" r="5.1"></circle>' +
            '<rect class="map-experience-label-bg" x="-18" y="7" width="36" height="13" rx="6.5"></rect>' +
            '<text class="map-experience-label" y="15.2">' + escapeHTML(label) + '</text>' +
          '</g>'
        );
      }).join('');
    } else if (layer === 'creators') {
      layerMarkers = creators.map(function (creator) {
        const region = regions.find(function (item) { return item.id === creator.regionId; });
        const center = getCityCenterPoint(region);
        const coords = formatLngLatAttr(center.lngLat);
        const coordsText = formatCoordsText(center.lngLat);
        return (
          '<g class="map-data-marker map-creator-marker" data-map-creator="' + escapeAttr(creator.id) + '" ' +
            'data-lnglat="' + escapeAttr(coords) + '" role="button" tabindex="0" ' +
            'aria-label="查看传承人' + escapeAttr(creator.name) + '（城市中心 ' + escapeAttr(coordsText) + '）" ' +
            'transform="translate(' + center.x.toFixed(2) + ' ' + center.y.toFixed(2) + ')">' +
            '<title>' + escapeHTML(creator.name + ' · ' + coordsText) + '</title>' +
            '<circle class="map-creator-halo" r="9"></circle>' +
            '<circle class="map-creator-dot" r="6.2"></circle>' +
            '<text class="map-creator-initial" y="2.4">' + escapeHTML(creator.avatar) + '</text>' +
            '<rect class="map-creator-label-bg" x="-19" y="8" width="38" height="12" rx="6"></rect>' +
            '<text class="map-creator-label" y="15.6">' + escapeHTML(creator.name) + '</text>' +
          '</g>'
        );
      }).join('');
    }

    if (els.mapLayerBadge) {
      const selectedCount = selectedRegion ? getFilteredRegionProjects(selectedRegion).length : 0;
      const filteredTotal = getFilteredProjectTotal();
      let badgeText = getMapLayerBadge(layer);
      if (layer === 'projects') {
        badgeText = state.mapCategory === 'all'
          ? dataProjectTotal() + ' 项 · ' + (selectedRegion ? selectedRegion.name + ' ' + selectedCount + ' 项' : '按城市聚合')
          : '筛选中 · ' + state.mapCategory + ' · ' + filteredTotal + ' 项';
      }
      els.mapLayerBadge.innerHTML = '<i aria-hidden="true"></i>' + escapeHTML(badgeText);
    }
    document.querySelectorAll('[data-map-layer]').forEach(function (tab) {
      const active = tab.getAttribute('data-map-layer') === layer;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', String(active));
    });

    els.mapCanvas.innerHTML =
      '<div class="map-fallback">' +
        '<svg class="map-svg map-svg--geo" viewBox="' + viewBox + '" preserveAspectRatio="xMidYMid meet" ' +
          'role="group" aria-label="大湾区非遗真实地理地图">' +
          '<defs>' +
            '<linearGradient id="map-geo-sea" x1="0" y1="0" x2="0" y2="1">' +
              '<stop offset="0" stop-color="#cfe9e6"></stop>' +
              '<stop offset="1" stop-color="#a9d6d6"></stop>' +
            '</linearGradient>' +
          '</defs>' +
          seaBase +
          contextShapes +
          cityShapes +
          graticule +
          layerMarkers +
        '</svg>' +
      '</div>';

    renderMapCategories();
    applyMapView();
  }
  function ensureMapEngine() {
    // 定制 SVG 图谱是主实现：不依赖 CDN，避免不同渲染器造成视觉漂移。
    // ECharts 实现保留在文件中作为可选实验，不在当前版本自动加载。
    window.requestAnimationFrame(resizeMap);
  }

  function requestECharts() {
    if (state.echartsRequested) {
      return;
    }
    state.echartsRequested = true;

    if (window.echarts) {
      state.echartsReady = true;
      if (state.route === 'home') {
        initialiseEChartsMap();
      }
      return;
    }

    const script = document.createElement('script');
    script.src = ECHARTS_CDN;
    script.async = true;
    script.onload = function () {
      state.echartsReady = Boolean(window.echarts);
      if (state.echartsReady && state.route === 'home') {
        initialiseEChartsMap();
      }
    };
    script.onerror = function () {
      state.echartsReady = false;
      // 网络不可用时继续使用内联 SVG 地图，交互与数据均不受影响。
    };
    document.head.appendChild(script);
  }

  function buildEChartsSvg() {
    const cityPaths = regions.map(function (region) {
      return '<path name="' + escapeAttr(region.name) + '" d="' + escapeAttr(region.path) + '"></path>';
    }).join('');

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + SVG_WIDTH + '" height="' + SVG_HEIGHT + '" ' +
        'viewBox="0 0 ' + SVG_WIDTH + ' ' + SVG_HEIGHT + '">' +
        '<path d="M207 83 C198 108 203 132 211 153 C223 184 221 210 213 237 L236 243 ' +
          'C248 210 240 177 231 158 C220 134 226 106 232 84 Z" fill="#dcebe5" opacity="0.52"></path>' +
        '<path d="M228 82 C218 124 226 158 238 185" fill="none" stroke="#c3dbd3" ' +
          'stroke-width="1" stroke-dasharray="2 5" opacity="0.8"></path>' +
        cityPaths +
      '</svg>'
    );
  }

  function buildMapOption() {
    const selected = getSelectedRegion();
    const data = regions.map(function (region) {
      const isSelected = selected && region.id === selected.id;
      const isSmall = region.id === 'macau';
      return {
        name: region.name,
        value: Array.isArray(region.projects) ? region.projects.length : 0,
        itemStyle: {
          areaColor: isSelected ? '#c2794a' : (MAP_FILLS[region.id] || '#e2eee7'),
          borderColor: '#123b37',
          borderWidth: 1.35,
          shadowBlur: isSelected ? 14 : 0,
          shadowColor: isSelected ? 'rgba(0,0,0,0.26)' : 'transparent'
        },
        label: {
          color: isSelected ? '#fff8eb' : '#1c433d',
          fontWeight: isSelected ? 700 : 600,
          fontSize: isSmall ? 8 : 9,
          offset: isSmall ? [17, 7] : [0, 0],
          align: isSmall ? 'left' : 'center'
        }
      };
    });

    return {
      animation: true,
      animationDuration: 520,
      animationDurationUpdate: 230,
      animationEasingUpdate: 'cubicOut',
      textStyle: {
        fontFamily: '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif'
      },
      series: [
        {
          type: 'map',
          map: MAP_NAME,
          roam: false,
          selectedMode: false,
          left: 4,
          right: 4,
          top: 2,
          bottom: 2,
          itemStyle: {
            areaColor: '#e2eee7',
            borderColor: '#123b37',
            borderWidth: 1.35
          },
          label: {
            show: true,
            formatter: '{b}',
            color: '#1c433d',
            fontSize: 9,
            fontWeight: 600,
            fontFamily: '-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif'
          },
          emphasis: {
            label: {
              show: true,
              color: '#fff8eb',
              fontWeight: 700
            },
            itemStyle: {
              areaColor: '#d39a61',
              borderColor: '#f6e5c9',
              borderWidth: 1.8
            }
          },
          data: data
        }
      ]
    };
  }

  function initialiseEChartsMap() {
    if (state.mapChart || !window.echarts || !els.mapCanvas) {
      return;
    }

    try {
      if (els.mapCanvas.getClientRects().length === 0) {
        return;
      }
      window.echarts.registerMap(MAP_NAME, { svg: buildEChartsSvg() });
      els.mapCanvas.innerHTML = '';
      const chart = window.echarts.init(els.mapCanvas, null, { renderer: 'canvas' });
      chart.setOption(buildMapOption(), true);
      chart.on('click', function (params) {
        if (!params || !params.name) {
          return;
        }
        const region = getRegionByName(params.name);
        if (region) {
          selectRegion(region.id);
        }
      });
      state.mapChart = chart;
      observeMapResize();
      window.requestAnimationFrame(function () {
        if (state.mapChart) {
          state.mapChart.resize();
        }
      });
    } catch (error) {
      state.mapChart = null;
      buildFallbackMap();
    }
  }

  function resizeMap() {
    if (!state.mapChart) {
      return;
    }
    try {
      state.mapChart.resize();
    } catch (error) {
      // ECharts 容器被隐藏时忽略 resize。
    }
  }

  function observeMapResize() {
    if (!window.ResizeObserver || !els.mapCanvas) {
      window.addEventListener('resize', debounceResize);
      return;
    }
    if (observeMapResize.observer) {
      return;
    }
    observeMapResize.observer = new ResizeObserver(function () {
      window.clearTimeout(state.mapResizeTimer);
      state.mapResizeTimer = window.setTimeout(resizeMap, 80);
    });
    observeMapResize.observer.observe(els.mapCanvas);
  }

  function debounceResize() {
    window.clearTimeout(state.mapResizeTimer);
    state.mapResizeTimer = window.setTimeout(resizeMap, 80);
  }

  function scrollMainToElement(element, extraOffset) {
    if (!element || !els.appMain) {
      return;
    }
    const mainRect = els.appMain.getBoundingClientRect();
    const elementRect = element.getBoundingClientRect();
    const top = Math.max(
      0,
      els.appMain.scrollTop + elementRect.top - mainRect.top - (extraOffset || 8)
    );
    els.appMain.scrollTo({ top: top, behavior: 'smooth' });
    try {
      window.scrollTo(0, 0);
    } catch (error) {
      // 固定了 body 后通常无需再处理。
    }
  }

  function scrollToRegionProjects() {
    scrollMainToElement(els.regionProjects, 8);
  }

  /* ------------------------------------------------------------------------
     6. Community renderers
     ------------------------------------------------------------------------ */
  function postTimeLabel(post) {
    if (post && post.createdAt) {
      const relative = formatTimeAgo(post.createdAt);
      if (relative) {
        return relative;
      }
    }
    return safeString(post && post.time, '刚刚');
  }

  function getVisiblePosts(ignoreFilter) {
    const user = getCurrentUser();
    const ownPosts = user
      ? state.userPosts.filter(function (post) {
          return post.authorId === user.id;
        }).sort(function (a, b) {
          return (b.createdAt || 0) - (a.createdAt || 0);
        })
      : [];
    const otherApproved = state.userPosts.filter(function (post) {
      return post.status === 'approved' && (!user || post.authorId !== user.id);
    }).sort(function (a, b) {
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    const approvedBase = (API_MODE ? [] : basePosts).filter(function (post) {
      return !post.status || post.status === 'approved';
    }).map(function (post) {
      return Object.assign({}, post, {
        status: 'approved',
        aiStatus: post.aiStatus || 'passed',
        aiHits: Array.isArray(post.aiHits) ? post.aiHits : [],
        reviewNote: post.reviewNote || '',
        isCreator: Boolean(post.isCreator)
      });
    });
    const all = ownPosts.concat(otherApproved, approvedBase);
    if (!ignoreFilter && state.communityFilter === 'creator') {
      return all.filter(function (post) {
        return Boolean(post.isCreator);
      });
    }
    return all;
  }

  function postStatusMeta(post, isOwn) {
    if (!isOwn) {
      return null;
    }
    if (post.status === 'pending') {
      return {
        label: post.aiStatus === 'flagged' ? 'AI 待复核 · 仅自己可见' : '审核中 · 仅自己可见',
        className: 'pending'
      };
    }
    if (post.status === 'rejected') {
      return { label: '未通过 · 仅自己可见', className: 'rejected' };
    }
    return { label: '已公开', className: 'approved' };
  }

  function renderCommunityFilters() {
    if (!els.communityFilters) {
      return;
    }
    const options = [
      { id: 'all', label: '全部动态' },
      { id: 'creator', label: '认证创作者' }
    ];
    els.communityFilters.innerHTML = options.map(function (option) {
      const active = state.communityFilter === option.id;
      return '<button class="feed-filter' + (active ? ' is-active' : '') + '" type="button" ' +
        'data-feed-filter="' + escapeAttr(option.id) + '" aria-pressed="' + String(active) + '">' +
        escapeHTML(option.label) + '</button>';
    }).join('');
  }

  function renderCommunityAvatars() {
    if (!els.communityAvatars) {
      return;
    }
    const allPosts = getVisiblePosts(true);
    const previewPosts = allPosts.slice(0, 4);
    let markup = previewPosts.map(function (post) {
      return (
        '<span class="mini-avatar mini-avatar--' + escapeAttr(avatarToneClass(post.avatarTone)) + '" ' +
          'title="' + escapeAttr(post.nickname) + '">' +
          escapeHTML(firstCharacter(post.avatar || post.nickname)) +
        '</span>'
      );
    }).join('');

    if (allPosts.length > previewPosts.length) {
      markup += '<span class="mini-avatar mini-avatar--more">+' + (allPosts.length - previewPosts.length) + '</span>';
    }
    if (!markup) {
      markup = '<span class="mini-avatar mini-avatar--more">湾</span>';
    }
    els.communityAvatars.innerHTML = markup;
  }

  function postCardHTML(post) {
    const user = getCurrentUser();
    const isOwn = Boolean(user && post.authorId === user.id);
    const liked = state.likedPosts.has(post.id);
    const likes = getPostLikes(post);
    const topic = safeString(post.topic);
    const imageLabel = safeString(post.imageCaption, '我拍下的手作瞬间');
    const review = postStatusMeta(post, isOwn);
    const canLike = (!isOwn || post.status === 'approved');
    const creatorBadge = post.isCreator
      ? '<span class="creator-badge">' + icon('verified') + '认证创作者</span>'
      : '';
    const ownBadge = isOwn ? '<span class="my-post-mark">我的发布</span>' : '';
    const statusBadge = review
      ? '<span class="post-status post-status--' + review.className + '">' + escapeHTML(review.label) + '</span>'
      : '';
    const reportMarkup = review
      ? '<p class="post-review-note">' +
          (post.reviewNote
            ? escapeHTML(post.reviewNote)
            : post.status === 'pending'
              ? '内容正在审核，通过后将对社区公开。'
              : '审核通过后即可参与社区互动。') +
        '</p>'
      : '';
    const likeLabel = !user
      ? '登录后点赞'
      : (canLike
          ? (liked ? '取消点赞' : '点赞') + '，当前 ' + likes + ' 个赞'
          : '待审核内容暂不可点赞');

    return (
      '<article class="post-card' + (isOwn && post.status !== 'approved' ? ' post-card--review' : '') +
        '" data-post-card="' + escapeAttr(post.id) + '">' +
        '<header class="post-head">' +
          '<span class="post-avatar avatar--' + escapeAttr(avatarToneClass(post.avatarTone)) + '" aria-hidden="true">' +
            escapeHTML(firstCharacter(post.avatar || post.nickname)) +
          '</span>' +
          '<div class="post-author">' +
            '<strong>' + escapeHTML(post.nickname) + creatorBadge + ownBadge + '</strong>' +
            '<span>' + escapeHTML(post.location || '湾区') + ' · ' + escapeHTML(postTimeLabel(post)) + '</span>' +
          '</div>' +
          (topic ? '<span class="post-topic">' + escapeHTML(topic) + '</span>' : '') +
        '</header>' +
        (statusBadge ? '<div class="post-status-row">' + statusBadge + '</div>' : '') +
        '<p class="post-copy">' + nl2br(post.content) + '</p>' +
        '<div class="post-media">' +
          artMarkup(
            {
              image: post.image,
              emoji: post.emoji,
              tone: post.imageTone,
              imageCaption: imageLabel
            },
            {
              alt: post.nickname + '分享的手作图片',
              label: imageLabel
            }
          ) +
        '</div>' +
        reportMarkup +
        '<footer class="post-footer">' +
          '<span class="post-footnote">' +
            (isOwn ? 'MY NOTE' : 'HANDMADE NOTE') +
            ' · 湾区手作现场' +
          '</span>' +
          '<div class="post-actions">' +
            '<button class="comment-button" type="button" data-open-post="' + escapeAttr(post.id) + '" ' +
              'aria-label="查看评论，共' + getCommentCount(post.id) + '条">' +
              icon('community') +
              '<span class="comment-count">' + getCommentCount(post.id) + '</span>' +
            '</button>' +
            '<button class="like-button' + (liked ? ' is-liked' : '') + '" type="button" ' +
              'data-like-post="' + escapeAttr(post.id) + '" aria-pressed="' + String(liked) + '" ' +
              'aria-label="' + escapeAttr(likeLabel) + '"' +
              (!user || !canLike ? ' data-like-gated="' + (!user ? 'login' : 'review') + '"' : '') +
              '>' +
              icon(canLike || !user ? 'heart' : 'lock') +
              '<span class="like-count">' + likes + '</span>' +
            '</button>' +
          '</div>' +
        '</footer>' +
      '</article>'
    );
  }

  function getCommentCount(postId) {
    return state.comments.filter(function (comment) {
      return comment.postId === postId && comment.status === 'approved';
    }).length;
  }

  function getCommentsForPost(postId) {
    const user = getCurrentUser();
    return state.comments.filter(function (comment) {
      if (comment.postId !== postId) {
        return false;
      }
      return comment.status === 'approved' ||
        (user && comment.authorId === user.id);
    }).sort(function (a, b) {
      return a.createdAt - b.createdAt;
    });
  }

  function commentItemHTML(comment) {
    const user = getCurrentUser();
    const isOwn = Boolean(user && comment.authorId === user.id);
    const status = statusMeta(comment.status);
    return (
      '<article class="comment-item">' +
        '<span class="comment-avatar avatar--' + escapeAttr(avatarToneClass(comment.avatarTone)) + '" aria-hidden="true">' +
          escapeHTML(firstCharacter(comment.avatar || comment.nickname)) +
        '</span>' +
        '<div class="comment-copy">' +
          '<div class="comment-head">' +
            '<strong>' + escapeHTML(comment.nickname) + '</strong>' +
            '<span>' + escapeHTML(formatTimeAgo(comment.createdAt)) + '</span>' +
            (isOwn && comment.status !== 'approved'
              ? '<span class="status-pill status-pill--' + status.className + '">' + status.label + '</span>'
              : '') +
          '</div>' +
          '<p>' + nl2br(comment.content) + '</p>' +
          (isOwn && comment.status === 'pending'
            ? '<span class="comment-review-note">' + icon('clock') + '评论审核中，通过后公开。</span>'
            : '') +
          (isOwn && comment.status === 'rejected'
            ? '<span class="comment-review-note is-rejected">' + icon('shield') +
              escapeHTML(comment.reviewNote || '评论未通过审核。') + '</span>'
            : '') +
        '</div>' +
      '</article>'
    );
  }

  function commentsListHTML(post) {
    const comments = getCommentsForPost(post.id);
    const user = getCurrentUser();
    if (!comments.length) {
      return (
        '<div class="comment-empty">' +
          icon('community') +
          '<p>还没有公开评论。' + (user ? '说点什么，让作者知道你在看。' : '登录后可以留下第一条评论。') + '</p>' +
        '</div>'
      );
    }
    return comments.map(commentItemHTML).join('');
  }

  function commentComposerHTML(post) {
    const user = getCurrentUser();
    if (post.status !== 'approved') {
      return '<div class="comment-blocked">' + icon('lock') +
        '<p>帖子审核通过并公开后，才会开放评论。</p></div>';
    }
    if (!user) {
      return (
        '<div class="comment-login-gate">' +
          '<p>登录后参与讨论，评论会先进入人工审核。</p>' +
          '<button class="btn-secondary" type="button" data-login-comment="' +
            escapeAttr(post.id) + '">登录后评论</button>' +
        '</div>'
      );
    }
    return (
      '<form class="comment-form" id="commentForm" novalidate>' +
        '<input type="hidden" id="commentPostId" value="' + escapeAttr(post.id) + '">' +
        '<label class="sr-only" for="commentContent">写下评论</label>' +
        '<textarea class="text-area text-area--comment" id="commentContent" maxlength="300" ' +
          'placeholder="说点具体的：哪一步最打动你，或者想问什么？"></textarea>' +
        '<div class="comment-form-foot">' +
          '<span id="commentCharCount">0 / 300</span>' +
          '<button class="btn-primary" type="submit">' + icon('send') + '发送评论</button>' +
        '</div>' +
        '<p class="comment-policy">' + icon('shield') +
          '评论先提交人工审核，通过后公开；请勿发布广告、引流或人身攻击。</p>' +
      '</form>'
    );
  }

  function postDetailHTML(post) {
    const user = getCurrentUser();
    const liked = state.likedPosts.has(post.id);
    const isOwn = Boolean(user && post.authorId === user.id);
    const review = postStatusMeta(post, isOwn);
    const likes = getPostLikes(post);
    const comments = getCommentsForPost(post.id);
    const approvedCount = getCommentCount(post.id);
    const ownPendingCount = comments.filter(function (comment) {
      return comment.authorId === (user && user.id) && comment.status !== 'approved';
    }).length;
    const creatorBadge = post.isCreator
      ? '<span class="creator-badge">' + icon('verified') + '认证创作者</span>'
      : '';
    const likedLabel = !user
      ? '登录后点赞'
      : '点赞，当前 ' + likes + ' 个赞';
    return (
      '<article class="post-detail-card">' +
        '<header class="post-head">' +
          '<span class="post-avatar avatar--' + escapeAttr(avatarToneClass(post.avatarTone)) + '" aria-hidden="true">' +
            escapeHTML(firstCharacter(post.avatar || post.nickname)) +
          '</span>' +
          '<div class="post-author">' +
            '<strong>' + escapeHTML(post.nickname) + creatorBadge + '</strong>' +
            '<span>' + escapeHTML(post.location || '湾区') + ' · ' + escapeHTML(postTimeLabel(post)) + '</span>' +
          '</div>' +
          (post.topic ? '<span class="post-topic">' + escapeHTML(post.topic) + '</span>' : '') +
        '</header>' +
        (review
          ? '<div class="post-status-row"><span class="post-status post-status--' + review.className + '">' +
            escapeHTML(review.label) + '</span></div>'
          : '') +
        '<p class="post-detail-copy">' + nl2br(post.content) + '</p>' +
        '<div class="post-detail-media">' +
          artMarkup(
            { image: post.image, emoji: post.emoji, tone: post.imageTone, imageCaption: post.imageCaption },
            { alt: post.nickname + '分享的手作图片', label: post.imageCaption || '手作记录' }
          ) +
        '</div>' +
        '<div class="post-detail-actions">' +
          '<button class="like-button' + (liked ? ' is-liked' : '') + '" type="button" ' +
            'data-like-post="' + escapeAttr(post.id) + '" aria-pressed="' + String(liked) + '" ' +
            'aria-label="' + escapeAttr(likedLabel) + '"' +
            (!user ? ' data-like-gated="login"' : '') + '>' +
            icon(user ? 'heart' : 'lock') +
            '<span class="like-count">' + likes + '</span>' +
          '</button>' +
          '<button class="post-share-button" type="button" data-share-app>' +
            icon('share') + '分享' +
          '</button>' +
          (API_MODE
            ? '<button class="post-share-button" type="button" data-report-target="post" ' +
              'data-report-id="' + escapeAttr(post.id) + '">' + icon('shield') + '举报</button>'
            : '') +
        '</div>' +
      '</article>' +
      '<section class="post-comments-section" aria-labelledby="postCommentsTitle">' +
        '<div class="comments-heading">' +
          '<h3 id="postCommentsTitle">评论 <span id="postCommentCount">' + approvedCount + '</span></h3>' +
          (ownPendingCount ? '<span class="comment-pending-count">' + ownPendingCount + ' 条待审核</span>' : '') +
        '</div>' +
        '<div class="comment-list" id="postComments">' + commentsListHTML(post) + '</div>' +
        commentComposerHTML(post) +
      '</section>'
    );
  }

  function openPostDetail(postId) {
    const post = getPost(postId);
    if (!post) {
      return;
    }
    openSheet({
      eyebrow: 'COMMUNITY NOTE · 社区手作',
      title: '动态详情',
      body: postDetailHTML(post)
    });
    const charCount = els.sheetBody.querySelector('#commentCharCount');
    const input = els.sheetBody.querySelector('#commentContent');
    if (input && charCount) {
      input.addEventListener('input', function () {
        charCount.textContent = input.value.length + ' / 300';
      });
    }
  }

  function refreshCommentCounts(postId) {
    document.querySelectorAll('[data-open-post="' + postId + '"] .comment-count').forEach(function (element) {
      element.textContent = String(getCommentCount(postId));
    });
  }

  function handleCommentSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget instanceof HTMLFormElement ? event.currentTarget : event.target;
    if (!form || form.id !== 'commentForm') {
      return;
    }
    const user = getCurrentUser();
    if (!user) {
      return;
    }
    const postId = (form.querySelector('#commentPostId') || {}).value || '';
    const input = form.querySelector('#commentContent');
    const content = input ? input.value.trim() : '';
    const post = getPost(postId);
    if (!post) {
      showToast('这条动态不存在。', { warm: true });
      return;
    }
    if (post.status !== 'approved') {
      showToast('帖子公开后才能评论。', { warm: true });
      return;
    }
    if (content.length < 2) {
      showToast('评论至少写 2 个字。', { warm: true });
      if (input) {
        input.focus();
      }
      return;
    }
    if (content.length > 300) {
      showToast('评论最多 300 字。', { warm: true });
      return;
    }
    if (API_MODE) {
      apiSubmitComment(post, content, input);
      return;
    }
    const hits = screenContent(content);
    const comment = normalizeComment({
      id: uniqueId('comment'),
      postId: postId,
      authorId: user.id,
      nickname: user.nickname,
      avatar: user.avatar,
      avatarTone: user.avatarTone,
      content: content,
      status: 'pending',
      aiStatus: hits.length ? 'flagged' : 'passed',
      aiHits: hits,
      createdAt: Date.now()
    });
    if (!comment) {
      return;
    }
    state.comments.push(comment);
    writeJSON(STORAGE.comments, state.comments);
    if (input) {
      input.value = '';
    }
    const charCount = els.sheetBody.querySelector('#commentCharCount');
    if (charCount) {
      charCount.textContent = '0 / 300';
    }
    const commentsBox = els.sheetBody.querySelector('#postComments');
    if (commentsBox) {
      commentsBox.innerHTML = commentsListHTML(post);
    }
    refreshCommentCounts(postId);
    showToast(hits.length
      ? '评论已提交，AI 初筛命中待复核词，等待人工确认。'
      : '评论已提交人工审核，通过后公开。');
  }

  function renderCommunityFeed() {
    if (!els.communityFeed) {
      return;
    }
    renderCommunityFilters();
    const posts = getVisiblePosts(false);
    if (!posts.length) {
      els.communityFeed.innerHTML =
        '<div class="empty-state"><span class="empty-state-icon" aria-hidden="true">✦</span>' +
        '<strong>' + (state.communityFilter === 'creator' ? '还没有认证创作者动态' : '还没有社区动态') +
        '</strong><p>点右下角，发布第一条手作体验。</p></div>';
    } else {
      els.communityFeed.innerHTML = posts.map(postCardHTML).join('');
    }
    if (els.communityCount) {
      els.communityCount.textContent = posts.length + ' 条';
    }
    renderCommunityAvatars();
  }

  function toggleLike(postId, button) {
    const post = getPost(postId);
    if (!post) {
      return;
    }
    const user = getCurrentUser();
    if (!user) {
      openLoginForIntent('community', { type: 'like', postId: postId });
      return;
    }
    const isOwn = post.authorId === user.id;
    if (isOwn && post.status !== 'approved') {
      showToast('内容审核通过后，作者才可点赞。', { warm: true });
      return;
    }

    if (API_MODE) {
      apiToggleLike(post, button);
      return;
    }

    const nowLiked = !state.likedPosts.has(postId);
    if (nowLiked) {
      state.likedPosts.add(postId);
    } else {
      state.likedPosts.delete(postId);
    }
    const saved = persistCurrentUserLikes();

    if (button) {
      const likes = getPostLikes(post);
      const countElement = button.querySelector('.like-count');
      button.classList.toggle('is-liked', nowLiked);
      button.setAttribute('aria-pressed', String(nowLiked));
      button.setAttribute('aria-label', (nowLiked ? '取消点赞' : '点赞') + '，当前 ' + likes + ' 个赞');
      if (countElement) {
        countElement.textContent = String(likes);
      }
      button.classList.remove('pop');
      // 重新触发一次心跳动画。
      void button.offsetWidth;
      button.classList.add('pop');
    }
    if (!saved) {
      showToast('点赞已在本页生效，但本地存储写入失败。', { warm: true });
    }
  }

  /* ------------------------------------------------------------------------
     7. Mall
     ------------------------------------------------------------------------ */
  function productSearchUrl(keyword) {
    return 'https://s.1688.com/selloffer/offer_search.htm?keywords=' + encodeURIComponent(keyword || '非遗 材料包');
  }

  function getProduct(productId) {
    return products.find(function (product) {
      return product.id === productId;
    }) || null;
  }

  function priceText(value) {
    const price = Number(value);
    return Number.isFinite(price) ? String(Math.round(price * 100) / 100) : '—';
  }

  function ratingMarkup(product) {
    return (
      '<span class="rating-line">' + icon('star') +
        '<strong>' + escapeHTML(String(product.rating || '4.8')) + '</strong>' +
        '<span>已售 ' + escapeHTML(String(product.sold || 0)) + '</span>' +
      '</span>'
    );
  }

  function productCardHTML(product) {
    return (
      '<article class="shop-product shop-product--' + escapeAttr(toneClass(product.tone)) + '">' +
        '<button class="shop-product-link" type="button" data-product-detail="' + escapeAttr(product.id) + '">' +
          '<span class="shop-product-media">' +
            artMarkup(product, {
              alt: product.name,
              label: product.category,
              preferThumb: true
            }) +
            '<span class="shop-product-badge">' + escapeHTML(product.badge || product.category) + '</span>' +
          '</span>' +
          '<span class="shop-product-copy">' +
            '<span class="shop-product-top">' +
              '<span class="shop-difficulty">' + escapeHTML(product.difficulty || '入门') + '</span>' +
              ratingMarkup(product) +
            '</span>' +
            '<strong class="shop-product-name">' + escapeHTML(product.name) + '</strong>' +
            '<span class="shop-product-desc">' + escapeHTML(product.description) + '</span>' +
            '<span class="shop-product-spec">' +
              icon('clock') + escapeHTML(product.duration || '约 2 小时') +
              '<i aria-hidden="true"></i>' +
              escapeHTML(product.category) +
            '</span>' +
          '</span>' +
        '</button>' +
        favoriteButtonHTML('product', product.id, product.name, 'favorite-button--card shop-favorite-card') +
        '<div class="shop-product-foot">' +
          '<span class="shop-price"><small>¥</small>' + escapeHTML(priceText(product.price)) + '</span>' +
          '<button class="shop-add-button" type="button" data-add-cart="' + escapeAttr(product.id) + '">' +
            icon('cart') + '加入采购车' +
          '</button>' +
        '</div>' +
      '</article>'
    );
  }

  function renderMallFilters() {
    if (!els.mallFilters) {
      return;
    }
    const filters = ['all', '入门', '中等', '进阶'];
    els.mallFilters.innerHTML = filters.map(function (filter) {
      const active = state.mallFilter === filter;
      const label = filter === 'all' ? '全部' : filter;
      return '<button class="shop-filter' + (active ? ' is-active' : '') + '" type="button" ' +
        'data-mall-filter="' + escapeAttr(filter) + '" aria-pressed="' + String(active) + '">' +
        escapeHTML(label) + '</button>';
    }).join('');
  }

  function renderMall() {
    if (!els.productList) {
      return;
    }
    renderMallFilters();
    const filtered = products.filter(function (product) {
      return state.mallFilter === 'all' || product.difficulty === state.mallFilter;
    });
    els.productList.innerHTML = filtered.length
      ? filtered.map(productCardHTML).join('')
      : emptyStateHTML('✦', '这个难度还没有材料包', '切换其他难度看看，或直接搜索想要的手艺。');
    if (els.mallProductCount) {
      els.mallProductCount.textContent = filtered.length + ' 件好物';
    }
    refreshCartBadges();
  }

  /* Cart ------------------------------------------------------------------ */
  function saveCart() {
    writeJSON(STORAGE.cart, state.cart);
    refreshCartBadges();
  }

  function getCartCount() {
    if (API_MODE && state.serverCart) {
      return Math.max(0, Number(state.serverCart.count) || 0);
    }
    return state.cart.reduce(function (sum, item) {
      return sum + item.quantity;
    }, 0);
  }

  function getCartTotal() {
    if (API_MODE && state.serverCart) {
      // 金额以服务端 priceSnapshotCents 汇总为准（契约 §5.4）。
      return Math.max(0, Number(state.serverCart.totalCents) || 0) / 100;
    }
    return state.cart.reduce(function (sum, item) {
      const product = getProduct(item.productId);
      return sum + (product ? Number(product.price) * item.quantity : 0);
    }, 0);
  }

  function getCartDetailed() {
    return state.cart.map(function (item) {
      const product = getProduct(item.productId);
      return product ? { product: product, quantity: item.quantity } : null;
    }).filter(Boolean);
  }

  function refreshCartBadges() {
    const count = getCartCount();
    [els.mallCartCount, els.mallCartFabCount].forEach(function (badge) {
      if (!badge) {
        return;
      }
      badge.textContent = String(count);
      badge.hidden = count === 0;
    });
    const profileCount = document.getElementById('profileCartQuickCount');
    if (profileCount) {
      profileCount.textContent = count === 0 ? '空' : count + ' 件';
    }
    const profileCartTotal = document.getElementById('profileCartQuickTotal');
    if (profileCartTotal) {
      profileCartTotal.textContent = count === 0 ? '还没有选材料' : '¥' + priceText(getCartTotal());
    }
  }

  function addToCart(productId, quantity) {
    const product = getProduct(productId);
    if (!product) {
      return;
    }
    if (API_MODE) {
      apiCartAdd(product, quantity);
      return;
    }
    const addQuantity = Math.max(1, Math.min(99, Math.round(Number(quantity) || 1)));
    const existing = state.cart.find(function (item) {
      return item.productId === productId;
    });
    if (existing) {
      existing.quantity = Math.min(99, existing.quantity + addQuantity);
    } else {
      state.cart.push({ productId: productId, quantity: addQuantity });
    }
    saveCart();
    showToast('已加入采购车：' + product.name);
  }

  function setCartQuantity(productId, quantity) {
    if (API_MODE) {
      apiCartSetQuantity(productId, quantity);
      return;
    }
    const item = state.cart.find(function (entry) {
      return entry.productId === productId;
    });
    if (!item) {
      return;
    }
    const next = Math.round(Number(quantity));
    if (!Number.isFinite(next) || next <= 0) {
      removeCartItem(productId);
      return;
    }
    item.quantity = Math.min(99, next);
    saveCart();
    refreshCartSheet();
  }

  function removeCartItem(productId) {
    if (API_MODE) {
      apiCartRemove(productId);
      return;
    }
    state.cart = state.cart.filter(function (item) {
      return item.productId !== productId;
    });
    saveCart();
    refreshCartSheet();
  }

  function clearCart() {
    if (API_MODE) {
      apiCartClear();
      return;
    }
    if (!state.cart.length) {
      return;
    }
    state.cart = [];
    saveCart();
    refreshCartSheet();
    showToast('采购车已清空。');
  }

  function cartBodyHTML() {
    const items = getCartDetailed();
    if (!items.length) {
      return (
        '<div class="cart-empty">' +
          '<span class="cart-empty-icon">' + icon('cart') + '</span>' +
          '<h3>采购车还是空的</h3>' +
          '<p>挑一份材料包，周末给自己安排一次动手的时间。</p>' +
          '<button class="btn-primary" type="button" data-route="mall">去逛材料包</button>' +
        '</div>'
      );
    }
    return (
      '<div class="cart-summary">' +
        '<div><span>已选</span><strong>' + getCartCount() + ' 件</strong></div>' +
        '<div><span>预估材料费</span><strong>¥' + priceText(getCartTotal()) + '</strong></div>' +
      '</div>' +
      '<div class="cart-list">' +
        items.map(function (item) {
          const product = item.product;
          return (
            '<article class="cart-item">' +
              '<div class="cart-thumb">' +
                artMarkup(product, { alt: product.name, label: '' }) +
              '</div>' +
              '<div class="cart-copy">' +
                '<div class="cart-top">' +
                  '<strong>' + escapeHTML(product.name) + '</strong>' +
                  '<button class="cart-remove" type="button" data-cart-remove="' +
                    escapeAttr(product.id) + '" aria-label="移除' + escapeAttr(product.name) + '">' +
                    icon('trash') +
                  '</button>' +
                '</div>' +
                '<span class="cart-meta">' + escapeHTML(product.difficulty || '入门') + ' · ' +
                  escapeHTML(product.category) + '</span>' +
                '<div class="cart-foot">' +
                  '<span class="cart-price">¥' + priceText(product.price) + '</span>' +
                  '<div class="cart-stepper">' +
                    '<button type="button" data-cart-dec="' + escapeAttr(product.id) + '" aria-label="减少数量">' +
                      icon('minus') + '</button>' +
                    '<span>' + item.quantity + '</span>' +
                    '<button type="button" data-cart-inc="' + escapeAttr(product.id) + '" aria-label="增加数量">' +
                      icon('plus') + '</button>' +
                  '</div>' +
                '</div>' +
                '<a class="cart-1688" href="' + escapeAttr(productSearchUrl(product.searchKeyword)) + '" ' +
                  'target="_blank" rel="noopener noreferrer">去 1688 搜同款' + icon('external') + '</a>' +
              '</div>' +
            '</article>'
          );
        }).join('') +
      '</div>' +
      '<div class="cart-note">' +
        icon('shield') +
        '<p>可走演示结算：生成订单与溯源编号，支付不扣款；也可复制清单去 1688 比价。</p>' +
      '</div>' +
      '<div class="cart-actions">' +
        '<button class="btn-primary" type="button" data-checkout-cart>' + icon('cart') + '去结算</button>' +
        '<button class="btn-secondary" type="button" data-copy-cart>' + icon('send') + '复制清单</button>' +
        '<button class="btn-secondary" type="button" data-clear-cart>清空</button>' +
      '</div>'
    );
  }

  function refreshCartSheet() {
    if (!state.sheetOpen) {
      return;
    }
    const scroll = els.sheetBody.scrollTop;
    els.sheetBody.innerHTML = cartBodyHTML();
    els.sheetBody.scrollTop = scroll;
  }

  function openCartSheet() {
    openSheet({
      eyebrow: 'LOCAL PURCHASE LIST',
      title: '采购车',
      body: cartBodyHTML()
    });
  }

  function cartListText() {
    const items = getCartDetailed();
    if (!items.length) {
      return '';
    }
    const lines = ['湾区非遗 · 材料包采购清单', ''];
    items.forEach(function (item, index) {
      lines.push((index + 1) + '. ' + item.product.name + ' × ' + item.quantity +
        '  ¥' + priceText(Number(item.product.price) * item.quantity));
    });
    lines.push('');
    lines.push('合计：¥' + priceText(getCartTotal()));
    lines.push('说明：本清单由「湾区非遗」演示页生成，交易请前往 1688 搜索购买。');
    return lines.join('\n');
  }

  async function copyCartList() {
    const text = cartListText();
    if (!text) {
      showToast('采购车还是空的。', { warm: true });
      return;
    }
    const copied = await copyText(text);
    showToast(copied ? '采购清单已复制，可粘贴到 1688 或微信。' : '复制失败，请手动选择商品名称。',
      copied ? {} : { warm: true });
  }

  /* Product detail -------------------------------------------------------- */
  function traceCardHTML(product) {
    const trace = product && product.trace;
    if (!trace) {
      return '';
    }
    const creator = getCreator(trace.makerId);
    return (
      '<section class="trace-card" aria-label="产品溯源">' +
        '<div class="trace-head">' +
          '<span class="trace-badge">' + icon('shield') + '来源可查</span>' +
          '<span>批次 ' + escapeHTML(trace.batch) + '</span>' +
        '</div>' +
        '<div class="trace-grid">' +
          '<div><span>工坊</span><strong>' + escapeHTML(trace.maker) + '</strong></div>' +
          '<div><span>产地</span><strong>' + escapeHTML(trace.origin) + '</strong></div>' +
          '<div><span>材料</span><strong>' + escapeHTML(trace.material) + '</strong></div>' +
          '<div><span>质检</span><strong>' + escapeHTML(trace.inspectedAt) + '</strong></div>' +
        '</div>' +
        '<div class="trace-steps">' + trace.steps.map(function (step, index) {
          return '<span><i>' + (index + 1) + '</i>' + escapeHTML(step) + '</span>';
        }).join('') + '</div>' +
        (creator
          ? '<button class="trace-maker" type="button" data-creator-profile="' + escapeAttr(creator.id) + '">' +
            '认识主理人 · ' + escapeHTML(creator.name) + icon('arrow-right', 'icon--small') + '</button>'
          : '') +
        '<p class="trace-note">' + escapeHTML(trace.note) + '</p>' +
      '</section>'
    );
  }

  function productDetailHTML(product, quantity) {
    const materials = Array.isArray(product.materials) ? product.materials : [];
    const includes = Array.isArray(product.includes) ? product.includes : [];
    const total = Number(product.price) * quantity;
    return (
      '<div class="product-detail-cover">' +
        artMarkup(product, { alt: product.name, label: product.category }) +
      '</div>' +
      '<div class="detail-kickers">' +
        '<span class="detail-kicker">' + escapeHTML(product.category) + '</span>' +
        '<span class="detail-kicker detail-kicker--level">' + escapeHTML(product.difficulty || '入门') + '</span>' +
      '</div>' +
      '<h3 class="detail-title">' + escapeHTML(product.name) + '</h3>' +
      '<div class="detail-product-rating">' + ratingMarkup(product) +
        '<span>' + icon('clock') + escapeHTML(product.duration || '约 2 小时') + '</span>' +
      '</div>' +
      '<p class="detail-intro">' + escapeHTML(product.description) + '</p>' +
      '<div class="detail-divider" aria-hidden="true"></div>' +
      '<h4 class="detail-subtitle">材料包里有什么</h4>' +
      '<ul class="detail-list">' + materials.map(function (item) {
        return '<li>' + icon('check') + escapeHTML(item) + '</li>';
      }).join('') + '</ul>' +
      '<h4 class="detail-subtitle">你会完成</h4>' +
      '<ul class="detail-list">' + includes.map(function (item) {
        return '<li>' + icon('sparkles') + escapeHTML(item) + '</li>';
      }).join('') + '</ul>' +
      traceCardHTML(product) +
      '<div class="product-detail-buy">' +
        '<div class="product-detail-price"><small>预估材料费</small><strong>¥' + priceText(total) + '</strong></div>' +
        '<div class="product-qty">' +
          '<button type="button" data-product-qty-minus aria-label="减少数量">' + icon('minus') + '</button>' +
          '<span data-product-qty-value>' + quantity + '</span>' +
          '<button type="button" data-product-qty-plus aria-label="增加数量">' + icon('plus') + '</button>' +
        '</div>' +
      '</div>' +
      '<button class="btn-primary product-add-main" type="button" data-product-add>' +
        icon('cart') + '加入采购车' +
      '</button>' +
      '<div class="detail-secondary-actions">' +
        favoriteButtonHTML('product', product.id, product.name, 'detail-utility') +
        '<a class="btn-secondary" href="' + escapeAttr(productSearchUrl(product.searchKeyword)) + '" ' +
          'target="_blank" rel="noopener noreferrer">去 1688 搜同款' + icon('external') + '</a>' +
        '<button class="btn-secondary" type="button" data-share-app>分享</button>' +
      '</div>' +
      '<div class="detail-footnote">' + icon('shield') +
        '<span>演示支付不扣款；订单与溯源编号只保存在当前浏览器。正式环境价格、库存与物流以服务端为准。</span>' +
      '</div>'
    );
  }

  function openProductDetail(productId) {
    const product = getProduct(productId);
    if (!product) {
      return;
    }
    let quantity = 1;
    const maxQuantity = 9;
    openSheet({
      eyebrow: 'MATERIAL KIT · 材料包',
      title: '材料包详情',
      body: productDetailHTML(product, quantity)
    });
    const body = els.sheetBody;
    const value = body.querySelector('[data-product-qty-value]');
    const total = body.querySelector('.product-detail-price strong');
    const update = function () {
      if (value) {
        value.textContent = String(quantity);
      }
      if (total) {
        total.textContent = '¥' + priceText(Number(product.price) * quantity);
      }
      const minus = body.querySelector('[data-product-qty-minus]');
      if (minus) {
        minus.disabled = quantity <= 1;
      }
      const plus = body.querySelector('[data-product-qty-plus]');
      if (plus) {
        plus.disabled = quantity >= maxQuantity;
      }
    };
    body.querySelector('[data-product-qty-minus]').addEventListener('click', function () {
      if (quantity > 1) {
        quantity -= 1;
        update();
      }
    });
    body.querySelector('[data-product-qty-plus]').addEventListener('click', function () {
      if (quantity < maxQuantity) {
        quantity += 1;
        update();
      }
    });
    body.querySelector('[data-product-add]').addEventListener('click', function () {
      addToCart(product.id, quantity);
      closeSheet();
    });
    update();
  }

  /* ------------------------------------------------------------------------
     7.1 Orders, payment demo and traceability
     ------------------------------------------------------------------------ */
  function saveOrders() {
    writeJSON(STORAGE.orders, state.orders);
  }

  function getOrder(orderId) {
    return state.orders.find(function (order) {
      return order.id === orderId;
    }) || null;
  }

  function getCurrentUserOrders() {
    const user = getCurrentUser();
    if (!user) {
      return [];
    }
    return state.orders.filter(function (order) {
      return order.userId === user.id;
    }).sort(function (a, b) {
      return b.createdAt - a.createdAt;
    });
  }

  function orderStatusMeta(status) {
    return ORDER_STATUS_META[status] || ORDER_STATUS_META.pending_payment;
  }

  function orderItemCount(order) {
    return (order && Array.isArray(order.items) ? order.items : []).reduce(function (sum, item) {
      return sum + Number(item.quantity || 0);
    }, 0);
  }

  function orderTraceCode(product) {
    const trace = product && product.trace;
    const batch = trace && trace.batch ? trace.batch : 'GBA-2601';
    return batch + '-' + String(Math.floor(100 + Math.random() * 900));
  }

  function createOrderFromCart(address, note) {
    const user = getCurrentUser();
    const items = getCartDetailed();
    if (!user || !items.length) {
      return null;
    }
    const order = {
      id: 'GBA' + String(Date.now()).slice(-8),
      userId: user.id,
      items: items.map(function (item) {
        return {
          productId: item.product.id,
          name: item.product.name,
          price: Number(item.product.price),
          quantity: item.quantity,
          image: item.product.image,
          traceCode: orderTraceCode(item.product)
        };
      }),
      total: getCartTotal(),
      status: 'pending_payment',
      paymentMethod: '',
      address: address,
      note: note || '',
      createdAt: Date.now(),
      paidAt: null,
      shippedAt: null,
      completedAt: null,
      cancelledAt: null,
      afterSaleAt: null,
      refundedAt: null
    };
    state.orders.unshift(order);
    saveOrders();
    state.cart = [];
    saveCart();
    return order;
  }

  function addressSummary(address) {
    if (!address) {
      return '未填写收货信息';
    }
    return [address.name, address.phone, address.detail].filter(Boolean).join(' · ');
  }

  function checkoutBodyHTML() {
    const user = getCurrentUser();
    const items = getCartDetailed();
    return (
      '<div class="checkout-summary">' +
        '<div><span>商品</span><strong>' + getCartCount() + ' 件</strong></div>' +
        '<div><span>应付</span><strong>¥' + priceText(getCartTotal()) + '</strong></div>' +
      '</div>' +
      '<div class="checkout-items">' + items.map(function (item) {
        return '<div class="checkout-item"><span>' + escapeHTML(item.product.name) + ' × ' + item.quantity +
          '</span><b>¥' + priceText(Number(item.product.price) * item.quantity) + '</b></div>';
      }).join('') + '</div>' +
      '<form class="checkout-form" id="checkoutForm" novalidate>' +
        '<label class="form-field"><span>收货人</span>' +
          '<input class="text-input" id="checkoutName" type="text" maxlength="24" ' +
            'value="' + escapeAttr(user ? user.nickname : '') + '" placeholder="请输入姓名"></label>' +
        '<label class="form-field"><span>手机号</span>' +
          '<input class="text-input" id="checkoutPhone" type="tel" maxlength="11" inputmode="numeric" ' +
            'value="' + escapeAttr(user && user.phone ? user.phone : '') + '" placeholder="用于联系收货"></label>' +
        '<label class="form-field"><span>收货地址</span>' +
          '<textarea class="text-area text-area--small" id="checkoutAddress" maxlength="180" ' +
            'placeholder="省 / 市 / 区 / 街道 / 门牌"></textarea></label>' +
        '<label class="form-field"><span>订单备注 <em class="optional">可选</em></span>' +
          '<input class="text-input" id="checkoutNote" type="text" maxlength="120" ' +
            'placeholder="例如：周末送达 / 需要礼品包装"></label>' +
        '<p class="checkout-demo-note">' + icon('shield') +
          '<span>' + (API_MODE
            ? '在线下单：金额以服务端商品价格快照为准，订单与溯源编号写入服务端数据库。'
            : '演示下单：生成订单与溯源编号，支付不扣款。正式环境需后端库存、支付与物流接口。') + '</span></p>' +
        '<button class="btn-primary" type="submit">' + icon('cart') + '提交订单</button>' +
      '</form>'
    );
  }

  function openCheckoutSheet() {
    if (!getCurrentUser()) {
      showToast('结算前请先登录。', { warm: true });
      openLoginForIntent('mall', { type: 'checkout' });
      return;
    }
    if (!state.cart.length) {
      showToast('采购车还是空的。', { warm: true });
      return;
    }
    closeSheet({ restoreFocus: false });
    window.setTimeout(function () {
      openSheet({
        eyebrow: 'CHECKOUT · 材料包结算',
        title: '确认订单',
        body: checkoutBodyHTML()
      });
    }, 80);
  }

  function handleCheckoutSubmit(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.id !== 'checkoutForm') {
      return;
    }
    event.preventDefault();
    if (!getCurrentUser()) {
      showToast('登录状态已失效，请重新登录。', { warm: true });
      openLoginForIntent('mall', { type: 'checkout' });
      return;
    }
    const nameInput = form.querySelector('#checkoutName');
    const phoneInput = form.querySelector('#checkoutPhone');
    const addressInput = form.querySelector('#checkoutAddress');
    const noteInput = form.querySelector('#checkoutNote');
    const name = safeString(nameInput ? nameInput.value : '').trim();
    const phone = normalizePhone(phoneInput ? phoneInput.value : '');
    const detail = safeString(addressInput ? addressInput.value : '').trim();
    const note = safeString(noteInput ? noteInput.value : '').trim();
    if (name.length < 2) {
      showToast('请填写收货人姓名。', { warm: true });
      return;
    }
    if (!PHONE_PATTERN.test(phone)) {
      showToast('请填写 11 位有效手机号。', { warm: true });
      return;
    }
    if (detail.length < 6) {
      showToast('请填写完整收货地址。', { warm: true });
      return;
    }
    if (API_MODE) {
      apiCreateOrder({ name: name, phone: phone, detail: detail }, note);
      return;
    }
    const order = createOrderFromCart({ name: name, phone: phone, detail: detail }, note);
    if (!order) {
      showToast('订单生成失败，请重试。', { warm: true });
      return;
    }
    closeSheet({ restoreFocus: false });
    showToast('订单已生成，请完成演示支付。');
    window.setTimeout(function () {
      openPaymentSheet(order.id);
    }, 160);
  }

  function paymentBodyHTML(order) {
    return (
      '<div class="payment-order">' +
        '<span class="payment-kicker">订单 ' + escapeHTML(order.id) + '</span>' +
        '<strong>¥' + priceText(order.total) + '</strong>' +
        '<p>' + orderItemCount(order) + ' 件材料包 · 送至 ' + escapeHTML(order.address.name) + '</p>' +
      '</div>' +
      '<div class="payment-methods" role="radiogroup" aria-label="支付方式">' +
        '<label class="payment-method"><input type="radio" name="paymentMethod" value="wechat" checked>' +
          '<span class="payment-mark">微</span><span><strong>微信支付</strong><small>演示通道 · 不扣款</small></span></label>' +
        '<label class="payment-method"><input type="radio" name="paymentMethod" value="alipay">' +
          '<span class="payment-mark payment-mark--blue">支</span><span><strong>支付宝</strong><small>演示通道 · 不扣款</small></span></label>' +
      '</div>' +
      '<p class="payment-note">' + icon('shield') +
        '<span>' + (API_MODE
          ? '服务端 mock 支付通道：点击后由服务端把订单推进到「待发货」，不产生真实扣款。'
          : '这是本地演示支付。点击后只把订单状态改为「待发货」，不会调用真实支付接口，也不会产生扣款。') + '</span></p>' +
      '<button class="btn-primary payment-submit" type="button" data-payment-confirm="' + escapeAttr(order.id) + '">' +
        icon('check') + (API_MODE ? '确认支付' : '确认支付（演示）') + '</button>' +
      '<button class="btn-secondary payment-later" type="button" data-sheet-close>稍后支付</button>'
    );
  }

  function openPaymentSheet(orderId) {
    const order = getOrder(orderId);
    if (!order || order.status !== 'pending_payment') {
      showToast('订单已支付或状态已变化。', { warm: true });
      return;
    }
    openSheet({
      eyebrow: API_MODE ? 'PAYMENT · 在线支付' : 'PAYMENT · 演示支付',
      title: '完成支付',
      body: paymentBodyHTML(order)
    });
  }

  function payOrder(orderId) {
    const order = getOrder(orderId);
    if (!order || order.status !== 'pending_payment') {
      return;
    }
    if (API_MODE) {
      apiPayOrder(order);
      return;
    }
    const checked = document.querySelector('input[name="paymentMethod"]:checked');
    order.paymentMethod = checked ? checked.value : 'wechat';
    order.status = 'paid';
    order.paidAt = Date.now();
    saveOrders();
    closeSheet({ restoreFocus: false });
    showToast('演示支付成功，订单已进入待发货。');
    if (state.route === 'profile') {
      renderProfile();
    }
    if (state.route === 'audit') {
      renderAudit();
    }
    window.setTimeout(function () {
      openOrderDetail(order.id);
    }, 180);
  }

  function cancelOrder(orderId) {
    const order = getOrder(orderId);
    if (!order || order.status !== 'pending_payment') {
      return;
    }
    if (API_MODE) {
      apiOrderAction(order, 'cancel', null, '订单已取消。');
      return;
    }
    order.status = 'cancelled';
    order.cancelledAt = Date.now();
    saveOrders();
    renderOrdersContext();
    showToast('订单已取消。', { warm: true });
  }

  function completeOrder(orderId) {
    const order = getOrder(orderId);
    if (!order || order.status !== 'shipped') {
      return;
    }
    if (API_MODE) {
      // v4 契约 §5.4 未开放「用户确认收货」接口，服务端当前没有对应端点。
      showToast('确认收货接口尚未开放，请联系运营在服务端完成发货/完成流转。', { warm: true });
      return;
    }
    order.status = 'completed';
    order.completedAt = Date.now();
    saveOrders();
    renderOrdersContext();
    showToast('已确认收货。');
  }

  function requestAfterSale(orderId) {
    const order = getOrder(orderId);
    if (!order || ['paid', 'shipped', 'completed'].indexOf(order.status) < 0) {
      return;
    }
    if (API_MODE) {
      apiOrderAction(order, 'after-sale', null, '售后申请已提交。');
      return;
    }
    order.status = 'after_sale';
    order.afterSaleAt = Date.now();
    saveOrders();
    renderOrdersContext();
    showToast('售后申请已提交，运营会在演示后台处理。');
  }

  function shipOrder(orderId) {
    const order = getOrder(orderId);
    if (!order || order.status !== 'paid') {
      return;
    }
    if (API_MODE) {
      apiAdminOrderAction(order, 'ship', '订单已标记发货。');
      return;
    }
    order.status = 'shipped';
    order.shippedAt = Date.now();
    saveOrders();
    renderOrdersContext();
    showToast('订单已标记发货。');
  }

  function refundOrder(orderId) {
    const order = getOrder(orderId);
    if (!order || ['after_sale', 'paid', 'shipped', 'completed'].indexOf(order.status) < 0) {
      return;
    }
    if (API_MODE) {
      apiAdminOrderAction(order, 'refund', '售后已退款。');
      return;
    }
    order.status = 'refunded';
    order.refundedAt = Date.now();
    saveOrders();
    renderOrdersContext();
    showToast('售后已退款（演示）。');
  }

  function renderOrdersContext() {
    if (state.route === 'profile') {
      renderProfile();
    }
    if (state.route === 'audit') {
      renderAudit();
    }
    if (state.sheetOpen) {
      const openOrders = document.querySelector('#ordersSheet .orders-list');
      const openOrder = document.getElementById('orderDetail');
      if (openOrders) {
        const orders = getCurrentUserOrders();
        openOrders.innerHTML = orders.length
          ? orders.map(orderCardHTML).join('')
          : '<p class="detail-text">还没有订单。</p>';
      } else if (openOrder) {
        openOrder.innerHTML = orderDetailBodyHTML(getOrder(openOrder.getAttribute('data-order-id')));
      }
    }
  }

  function orderCardHTML(order) {
    const meta = orderStatusMeta(order.status);
    const items = order.items.map(function (item) {
      return item.name;
    }).join('、');
    return (
      '<article class="order-card order-card--' + escapeAttr(meta.tone) + '">' +
        '<div class="order-card-top">' +
          '<span class="order-number">' + escapeHTML(order.id) + '</span>' +
          '<span class="order-status order-status--' + escapeAttr(meta.tone) + '">' + escapeHTML(meta.label) + '</span>' +
        '</div>' +
        '<strong class="order-card-title">' + escapeHTML(truncate(items, 34)) + '</strong>' +
        '<p class="order-card-meta">' + orderItemCount(order) + ' 件 · ' +
          escapeHTML(addressSummary(order.address)) + '</p>' +
        '<div class="order-card-foot">' +
          '<b>¥' + priceText(order.total) + '</b>' +
          '<div class="order-card-actions">' +
            (order.status === 'pending_payment'
              ? '<button class="order-action order-action--primary" type="button" data-order-pay="' + escapeAttr(order.id) + '">去支付</button>' +
                '<button class="order-action" type="button" data-order-cancel="' + escapeAttr(order.id) + '">取消</button>'
              : '') +
            (order.status === 'shipped' && !API_MODE
              ? '<button class="order-action order-action--primary" type="button" data-order-complete="' + escapeAttr(order.id) + '">确认收货</button>'
              : '') +
            (['paid', 'shipped', 'completed'].indexOf(order.status) >= 0
              ? '<button class="order-action" type="button" data-order-aftersale="' + escapeAttr(order.id) + '">申请售后</button>'
              : '') +
            '<button class="order-action" type="button" data-order-detail="' + escapeAttr(order.id) + '">详情</button>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function ordersBodyHTML() {
    const orders = getCurrentUserOrders();
    if (!orders.length) {
      return (
        '<div class="orders-empty">' +
          '<span class="orders-empty-icon">' + icon('cart') + '</span>' +
          '<h3>还没有订单</h3>' +
          '<p>从材料包开始，挑一件想亲手做的东西。</p>' +
          '<button class="btn-primary" type="button" data-route="mall">去逛材料包</button>' +
        '</div>'
      );
    }
    return '<div class="orders-list" id="ordersSheet">' + orders.map(orderCardHTML).join('') + '</div>';
  }

  function openOrdersSheet() {
    if (!getCurrentUser()) {
      showToast('登录后查看订单。', { warm: true });
      openLoginForIntent('profile', { type: 'orders' });
      return;
    }
    openSheet({
      eyebrow: 'MY ORDERS · 我的订单',
      title: '我的订单',
      body: ordersBodyHTML()
    });
  }

  function orderTimelineHTML(order) {
    const steps = [
      { key: 'created', label: '已下单', at: order.createdAt },
      { key: 'paid', label: '已支付', at: order.paidAt },
      { key: 'shipped', label: '已发货', at: order.shippedAt },
      { key: 'completed', label: '已完成', at: order.completedAt }
    ];
    if (order.status === 'cancelled') {
      steps.splice(1, 3, { key: 'cancelled', label: '已取消', at: order.cancelledAt });
    }
    if (order.status === 'after_sale' || order.status === 'refunded') {
      steps.push({ key: 'after_sale', label: order.status === 'refunded' ? '已退款' : '售后中', at: order.afterSaleAt || order.refundedAt });
    }
    return '<ol class="order-timeline">' + steps.map(function (step) {
      const done = Boolean(step.at) || step.key === 'created';
      return '<li class="' + (done ? 'is-done' : '') + '"><i></i><span>' + escapeHTML(step.label) + '</span>' +
        (step.at ? '<small>' + escapeHTML(formatDateTime(step.at)) + '</small>' : '') + '</li>';
    }).join('') + '</ol>';
  }

  function orderDetailBodyHTML(order) {
    if (!order) {
      return '<p class="detail-text">订单不存在或已被删除。</p>';
    }
    const meta = orderStatusMeta(order.status);
    return (
      '<div class="order-detail" data-order-id="' + escapeAttr(order.id) + '">' +
        '<div class="order-detail-head">' +
          '<span class="order-number">' + escapeHTML(order.id) + '</span>' +
          '<span class="order-status order-status--' + escapeAttr(meta.tone) + '">' + escapeHTML(meta.label) + '</span>' +
        '</div>' +
        orderTimelineHTML(order) +
        '<div class="order-detail-items">' + order.items.map(function (item) {
          return '<div class="order-detail-item">' +
            '<span>' + escapeHTML(item.name) + ' × ' + item.quantity + '</span>' +
            '<b>¥' + priceText(item.price * item.quantity) + '</b>' +
            '<small>溯源编号 ' + escapeHTML(item.traceCode || '演示批次') + '</small>' +
          '</div>';
        }).join('') + '</div>' +
        '<div class="order-address"><strong>收货信息</strong><p>' + escapeHTML(addressSummary(order.address)) + '</p>' +
          (order.note ? '<p>备注：' + escapeHTML(order.note) + '</p>' : '') + '</div>' +
        '<div class="order-detail-total"><span>合计</span><strong>¥' + priceText(order.total) + '</strong></div>' +
        '<div class="order-detail-actions">' +
          (order.status === 'pending_payment'
            ? '<button class="btn-primary" type="button" data-order-pay="' + escapeAttr(order.id) + '">去支付</button>'
            : '') +
          (order.status === 'shipped' && !API_MODE
            ? '<button class="btn-primary" type="button" data-order-complete="' + escapeAttr(order.id) + '">确认收货</button>'
            : '') +
          (['paid', 'shipped', 'completed'].indexOf(order.status) >= 0
            ? '<button class="btn-secondary" type="button" data-order-aftersale="' + escapeAttr(order.id) + '">申请售后</button>'
            : '') +
          '<button class="btn-secondary" type="button" data-sheet-close>收起</button>' +
        '</div>' +
      '</div>'
    );
  }

  function openOrderDetail(orderId) {
    const order = getOrder(orderId);
    if (!order) {
      return;
    }
    openSheet({
      eyebrow: 'ORDER DETAIL · 订单详情',
      title: '订单详情',
      body: '<div id="orderDetail" data-order-id="' + escapeAttr(order.id) + '">' +
        orderDetailBodyHTML(order) + '</div>'
    });
  }

  /* ------------------------------------------------------------------------
     7.2 Experiences & bookings
     ------------------------------------------------------------------------ */
  function getExperience(experienceId) {
    return experiences.find(function (experience) {
      return experience.id === experienceId;
    }) || null;
  }

  function getExperienceRemaining(experience) {
    if (!experience) {
      return 0;
    }
    if (API_MODE && typeof experience.__apiRemaining === 'number') {
      return Math.max(0, experience.__apiRemaining);
    }
    const booked = state.bookings.reduce(function (sum, booking) {
      return booking.experienceId === experience.id && booking.status === 'confirmed'
        ? sum + booking.quantity
        : sum;
    }, 0);
    return Math.max(0, Number(experience.remaining || 0) - booked);
  }

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function getExperienceSessions(experience) {
    if (API_MODE && experience && Array.isArray(experience.__apiSessions)) {
      return experience.__apiSessions.slice();
    }
    const pattern = experience && experience.sessionPattern;
    if (!pattern) {
      return [];
    }
    const weekday = Math.max(0, Math.min(6, Math.round(Number(pattern.weekday))));
    const time = /^\d{2}:\d{2}$/.test(String(pattern.time || '')) ? String(pattern.time) : '14:00';
    const weeks = Math.max(1, Math.min(8, Math.round(Number(pattern.weeks) || 4)));
    const hour = Number(time.slice(0, 2));
    const minute = Number(time.slice(3, 5));
    const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const now = new Date();
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let delta = (weekday - base.getDay() + 7) % 7;
    if (delta === 0 && (now.getHours() > hour || (now.getHours() === hour && now.getMinutes() >= minute))) {
      delta = 7;
    }
    const sessions = [];
    for (let index = 0; index < weeks; index += 1) {
      const date = new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta + index * 7);
      const dateKey = date.getFullYear() + '-' + pad2(date.getMonth() + 1) + '-' + pad2(date.getDate());
      const label = (date.getMonth() + 1) + '月' + date.getDate() + '日';
      sessions.push({
        id: experience.id + '-' + dateKey,
        date: dateKey,
        label: label,
        weekday: weekdayNames[date.getDay()],
        time: time,
        display: label + ' ' + weekdayNames[date.getDay()] + ' ' + time
      });
    }
    return sessions;
  }

  function getBookingSessionLabel(booking, experience) {
    if (booking && booking.sessionLabel) {
      return booking.sessionLabel + (booking.sessionTime ? ' ' + booking.sessionTime : '');
    }
    return (experience && experience.nextSession) || '待确认场次';
  }

  function getCurrentUserBookings() {
    const user = getCurrentUser();
    if (!user) {
      return [];
    }
    return state.bookings.filter(function (booking) {
      return booking.userId === user.id && booking.status === 'confirmed';
    }).sort(function (a, b) {
      return b.createdAt - a.createdAt;
    });
  }

  function saveBookings() {
    writeJSON(STORAGE.bookings, state.bookings);
  }

  function distanceKm(from, to) {
    if (!from || !to) {
      return null;
    }
    const toRad = function (value) { return value * Math.PI / 180; };
    const earth = 6371;
    const dLat = toRad(Number(to.lat) - Number(from.lat));
    const dLng = toRad(Number(to.lng) - Number(from.lng));
    const lat1 = toRad(Number(from.lat));
    const lat2 = toRad(Number(to.lat));
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return earth * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function getExperienceDistance(experience) {
    if (!state.userLocation || !experience || !experience.geo) {
      return null;
    }
    return distanceKm(state.userLocation, experience.geo);
  }

  function formatDistance(km) {
    if (km === null || !Number.isFinite(km)) {
      return '';
    }
    return km < 1 ? '不足 1 km' : '约 ' + km.toFixed(km < 10 ? 1 : 0) + ' km';
  }

  function renderExperienceFilters() {
    if (!els.experienceFilters) {
      return;
    }
    const tags = [];
    experiences.forEach(function (experience) {
      (experience.interestTags || []).forEach(function (tag) {
        if (tags.indexOf(tag) < 0) {
          tags.push(tag);
        }
      });
    });
    const nearActive = state.experienceNear && state.userLocation;
    els.experienceFilters.innerHTML =
      '<button class="experience-filter' + (state.experienceInterest === 'all' ? ' is-active' : '') +
        '" type="button" data-experience-interest="all" aria-pressed="' +
        String(state.experienceInterest === 'all') + '">全部兴趣</button>' +
      tags.map(function (tag) {
        const active = state.experienceInterest === tag;
        return '<button class="experience-filter' + (active ? ' is-active' : '') +
          '" type="button" data-experience-interest="' + escapeAttr(tag) + '" aria-pressed="' +
          String(active) + '">' + escapeHTML(tag) + '</button>';
      }).join('') +
      '<button class="experience-filter experience-filter--near' + (nearActive ? ' is-active' : '') +
        '" type="button" data-experience-near aria-pressed="' + String(Boolean(nearActive)) + '">' +
        icon('pin') + (state.userLocation ? '离我最近' : '定位后按距离') + '</button>';
  }

  function renderExperiences() {
    if (!els.experienceList) {
      return;
    }
    renderExperienceFilters();
    let list = experiences.filter(function (experience) {
      return state.experienceInterest === 'all' ||
        (experience.interestTags || []).indexOf(state.experienceInterest) >= 0;
    });
    if (state.experienceNear && state.userLocation) {
      list = list.slice().sort(function (a, b) {
        const da = getExperienceDistance(a);
        const db = getExperienceDistance(b);
        return (da === null ? Infinity : da) - (db === null ? Infinity : db);
      });
    }
    els.experienceList.innerHTML = list.length
      ? list.map(experienceCardHTML).join('')
      : emptyStateHTML('⌖', '这个兴趣暂时没有排期', '换一个兴趣标签，或点「定位后按距离」看看附近的课。');
  }

  function requestUserLocation() {
    if (state.locationRequesting) {
      return;
    }
    if (!navigator.geolocation) {
      showToast('当前浏览器不支持定位，可按城市浏览体验。', { warm: true });
      return;
    }
    state.locationRequesting = true;
    if (els.mapLocateBtn) {
      els.mapLocateBtn.disabled = true;
      els.mapLocateBtn.classList.add('is-loading');
    }
    showToast('正在请求定位权限…');
    navigator.geolocation.getCurrentPosition(function (position) {
      state.userLocation = {
        lng: position.coords.longitude,
        lat: position.coords.latitude
      };
      state.locationRequesting = false;
      if (els.mapLocateBtn) {
        els.mapLocateBtn.disabled = false;
        els.mapLocateBtn.classList.remove('is-loading');
      }
      const selected = getSelectedRegion();
      const selectedKm = selected && selected.geo ? distanceKm(state.userLocation, selected.geo) : null;
      showToast(selectedKm === null
        ? '定位成功，体验列表已可按距离排序。'
        : '定位成功：' + selected.name + ' 距你' + formatDistance(selectedKm) + '。');
      renderExperiences();
    }, function () {
      state.locationRequesting = false;
      if (els.mapLocateBtn) {
        els.mapLocateBtn.disabled = false;
        els.mapLocateBtn.classList.remove('is-loading');
      }
      showToast('没有拿到定位权限，可继续按城市和兴趣浏览。', { warm: true });
    }, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 });
  }

  function experienceCardHTML(experience) {
    const remaining = getExperienceRemaining(experience);
    const distance = getExperienceDistance(experience);
    return (
      '<div class="experience-card-wrap">' +
      '<button class="experience-card" type="button" data-experience-detail="' + escapeAttr(experience.id) + '">' +
        '<span class="experience-media">' +
          artMarkup(
            { image: experience.image, emoji: '✦', tone: 'jade', imageCaption: experience.category },
            { alt: experience.title, label: experience.category }
          ) +
          '<span class="experience-date">' + escapeHTML(experience.nextSession) + '</span>' +
          '<span class="experience-remaining' + (remaining === 0 ? ' is-full' : '') + '">' +
            (remaining === 0 ? '已约满' : '余 ' + remaining + ' 位') +
          '</span>' +
        '</span>' +
        '<span class="experience-copy">' +
          '<span class="experience-topline">' +
            '<span>' + escapeHTML(experience.region) + (distance !== null
              ? '<em class="experience-distance"> · ' + escapeHTML(formatDistance(distance)) + '</em>'
              : '') + '</span>' +
            '<span class="experience-price">¥' + priceText(experience.price) + '</span>' +
          '</span>' +
          '<strong>' + escapeHTML(experience.title) + '</strong>' +
          '<span class="experience-sub">' + escapeHTML(experience.subtitle) + '</span>' +
          '<span class="experience-meta">' +
            icon('clock') + escapeHTML(experience.duration) +
            '<i aria-hidden="true"></i>' +
            icon('star') + escapeHTML(String(experience.rating)) +
          '</span>' +
        '</span>' +
      '</button>' +
      favoriteButtonHTML('experience', experience.id, experience.title, 'favorite-button--card') +
      '</div>'
    );
  }

  function bookingFormHTML(experience, user) {
    const remaining = getExperienceRemaining(experience);
    if (!user) {
      return (
        '<div class="booking-gate">' +
          '<span class="booking-gate-icon">' + icon('lock') + '</span>' +
          '<div><strong>登录后预约</strong><p>预约记录会保存在「我的」里，方便随时查看。</p></div>' +
          '<button class="btn-primary" type="button" data-login-booking="' +
            escapeAttr(experience.id) + '">去登录</button>' +
        '</div>'
      );
    }
    if (remaining <= 0) {
      return (
        '<div class="booking-gate booking-gate--full">' +
          '<span class="booking-gate-icon">' + icon('calendar') + '</span>' +
          '<div><strong>本场已约满</strong><p>可以关注下一场，或先去逛逛其他体验。</p></div>' +
        '</div>'
      );
    }
    const maxQuantity = Math.min(6, remaining);
    const defaultPhone = user.provider === 'phone' ? user.phone : '';
    const sessions = getExperienceSessions(experience);
    const defaultSession = sessions[0] || {
      id: experience.id,
      date: '',
      label: experience.nextSession,
      weekday: '',
      time: '',
      display: experience.nextSession
    };
    return (
      '<form class="booking-form" id="bookingForm" novalidate>' +
        '<input type="hidden" id="bookingExperienceId" value="' + escapeAttr(experience.id) + '">' +
        '<input type="hidden" id="bookingQty" value="1" data-max="' + maxQuantity + '">' +
        '<input type="hidden" id="bookingSessionId" value="' + escapeAttr(defaultSession.id) + '">' +
        '<input type="hidden" id="bookingSessionDate" value="' + escapeAttr(defaultSession.date) + '">' +
        '<input type="hidden" id="bookingSessionTime" value="' + escapeAttr(defaultSession.time) + '">' +
        '<input type="hidden" id="bookingSessionLabel" value="' + escapeAttr(defaultSession.label) + '">' +
        '<div class="booking-form-head">' +
          '<h3>预约这场体验</h3>' +
          '<span class="booking-spots">余 ' + remaining + ' 位</span>' +
        '</div>' +
        (sessions.length
          ? '<div class="booking-session-picker">' +
              '<div class="booking-session-head"><span>选择场次</span><em>未来 ' + sessions.length + ' 场</em></div>' +
              '<div class="booking-session-grid" role="group" aria-label="选择场次">' +
                sessions.map(function (session, index) {
                  return (
                    '<button class="booking-session-chip' + (index === 0 ? ' is-active' : '') + '" ' +
                      'type="button" data-booking-session="' + escapeAttr(session.id) + '" ' +
                      'data-session-label="' + escapeAttr(session.label + ' ' + session.weekday) + '" ' +
                      'data-session-date="' + escapeAttr(session.date) + '" ' +
                      'data-session-time="' + escapeAttr(session.time) + '" ' +
                      'aria-pressed="' + (index === 0 ? 'true' : 'false') + '">' +
                      '<span>' + escapeHTML(session.label) + '</span>' +
                      '<strong>' + escapeHTML(session.weekday) + '</strong>' +
                      '<em>' + escapeHTML(session.time) + '</em>' +
                    '</button>'
                  );
                }).join('') +
              '</div>' +
            '</div>'
          : '') +
        '<div class="form-grid">' +
          '<label class="form-field">' +
            '<span>联系人</span>' +
            '<input class="text-input" id="bookingName" type="text" maxlength="24" autocomplete="name" ' +
              'value="' + escapeAttr(user.nickname) + '" placeholder="怎么称呼你">' +
          '</label>' +
          '<label class="form-field">' +
            '<span>手机号</span>' +
            '<input class="text-input" id="bookingPhone" type="tel" maxlength="24" autocomplete="tel" ' +
              'inputmode="tel" value="' + escapeAttr(defaultPhone) + '" placeholder="用于联系确认">' +
          '</label>' +
        '</div>' +
        '<label class="form-field">' +
          '<span>想对手作老师说的话 <em class="optional">选填</em></span>' +
          '<textarea class="text-area text-area--small" id="bookingNote" maxlength="160" ' +
            'placeholder="例如：第一次做，需要提前准备什么？"></textarea>' +
        '</label>' +
        '<div class="booking-buy-row">' +
          '<div class="product-qty">' +
            '<button type="button" data-booking-qty-minus aria-label="减少人数">' + icon('minus') + '</button>' +
            '<span data-booking-qty-value>1</span>' +
            '<button type="button" data-booking-qty-plus aria-label="增加人数">' + icon('plus') + '</button>' +
          '</div>' +
          '<div class="booking-total"><span>合计</span><strong data-booking-total>¥' +
            priceText(experience.price) + '</strong></div>' +
        '</div>' +
        '<button class="btn-primary booking-submit" type="submit">确认预约（演示）</button>' +
        '<p class="booking-demo-note">' + icon('shield') +
          '<span>演示预约不产生真实占位或支付；提交后会写入「我的预约」。</span></p>' +
      '</form>'
    );
  }

  function experienceDetailHTML(experience) {
    const user = getCurrentUser();
    const highlights = Array.isArray(experience.highlights) ? experience.highlights : [];
    const includes = Array.isArray(experience.includes) ? experience.includes : [];
    return (
      '<div class="experience-detail-cover">' +
        artMarkup(
          { image: experience.image, emoji: '✦', tone: 'jade', imageCaption: experience.category },
          { alt: experience.title, label: experience.category }
        ) +
      '</div>' +
      '<div class="detail-kickers">' +
        '<span class="detail-kicker">' + escapeHTML(experience.category) + '体验</span>' +
        '<span class="detail-kicker detail-kicker--region">' + escapeHTML(experience.region) + '</span>' +
      '</div>' +
      '<h3 class="detail-title">' + escapeHTML(experience.title) + '</h3>' +
      '<p class="experience-detail-sub">' + escapeHTML(experience.subtitle) + '</p>' +
      '<div class="detail-product-rating">' +
        icon('star') + '<strong>' + escapeHTML(String(experience.rating)) + '</strong>' +
        '<span>' + escapeHTML(String(experience.reviewCount)) + ' 人参加过</span>' +
        '<span>' + icon('clock') + escapeHTML(experience.duration) + '</span>' +
      '</div>' +
      '<p class="detail-intro">' + escapeHTML(experience.description) + '</p>' +
      '<div class="experience-highlight-row">' +
        highlights.map(function (item) {
          return '<span>' + escapeHTML(item) + '</span>';
        }).join('') +
      '</div>' +
      '<button class="experience-host" type="button" data-creator-profile="' +
        escapeAttr(experience.creatorId) + '" aria-label="查看主理人' + escapeAttr(experience.host) + '">' +
        '<span class="experience-host-avatar">' + escapeHTML(firstCharacter(experience.host)) + '</span>' +
        '<div><strong>' + escapeHTML(experience.host) + '</strong>' +
          '<span>' + escapeHTML(experience.hostRole) + '</span></div>' +
        '<span class="experience-host-badge">' + icon('verified') + '查看档案</span>' +
      '</button>' +
      '<div class="experience-info-grid">' +
        '<div><span>' + icon('calendar') + '场次</span><strong>' +
          escapeHTML(experience.nextSession) + '</strong></div>' +
        '<div><span>' + icon('pin') + '地点</span><strong>' +
          escapeHTML(experience.address) + '</strong></div>' +
        (getExperienceDistance(experience) !== null
          ? '<div><span>' + icon('pin') + '距离</span><strong>' +
            escapeHTML(formatDistance(getExperienceDistance(experience))) + '</strong></div>'
          : '') +
      '</div>' +
      '<h4 class="detail-subtitle">这堂课包含</h4>' +
      '<ul class="detail-list">' + includes.map(function (item) {
        return '<li>' + icon('check') + escapeHTML(item) + '</li>';
      }).join('') + '</ul>' +
      '<div class="booking-block">' +
        bookingFormHTML(experience, user) +
      '</div>' +
      speakTextBlockHTML('experienceSpeakText', experience.title + '。' + experience.description) +
      detailUtilityRowHTML({
        type: 'experience',
        id: experience.id,
        name: experience.title,
        speakTarget: '#experienceSpeakText'
      }) +
      '<div class="detail-footnote">' + icon('pin') +
        '<span>' + escapeHTML(experience.notice) + '</span>' +
      '</div>' +
      '<div class="detail-secondary-actions">' +
        '<button class="btn-secondary" type="button" data-share-app>分享这场体验</button>' +
      '</div>'
    );
  }

  function openExperienceDetail(experienceId) {
    const experience = getExperience(experienceId);
    if (!experience) {
      return;
    }
    openSheet({
      eyebrow: 'WEEKEND WORKSHOP · 体验预约',
      title: '体验详情',
      body: experienceDetailHTML(experience)
    });
    const body = els.sheetBody;
    const qtyInput = body.querySelector('#bookingQty');
    const qtyValue = body.querySelector('[data-booking-qty-value]');
    const total = body.querySelector('[data-booking-total]');
    if (!qtyInput || !qtyValue) {
      return;
    }
    const max = Math.max(1, Number(qtyInput.getAttribute('data-max')) || 1);
    const update = function () {
      const quantity = Math.max(1, Math.min(max, Number(qtyInput.value) || 1));
      qtyInput.value = String(quantity);
      qtyValue.textContent = String(quantity);
      if (total) {
        total.textContent = '¥' + priceText(Number(experience.price) * quantity);
      }
      const minus = body.querySelector('[data-booking-qty-minus]');
      if (minus) {
        minus.disabled = quantity <= 1;
      }
      const plus = body.querySelector('[data-booking-qty-plus]');
      if (plus) {
        plus.disabled = quantity >= max;
      }
    };
    const minus = body.querySelector('[data-booking-qty-minus]');
    const plus = body.querySelector('[data-booking-qty-plus]');
    if (minus) {
      minus.addEventListener('click', function () {
        qtyInput.value = String(Math.max(1, Number(qtyInput.value) - 1));
        update();
      });
    }
    if (plus) {
      plus.addEventListener('click', function () {
        qtyInput.value = String(Math.min(max, Number(qtyInput.value) + 1));
        update();
      });
    }
    body.querySelectorAll('[data-booking-session]').forEach(function (button) {
      button.addEventListener('click', function () {
        body.querySelectorAll('[data-booking-session]').forEach(function (item) {
          item.classList.remove('is-active');
          item.setAttribute('aria-pressed', 'false');
        });
        button.classList.add('is-active');
        button.setAttribute('aria-pressed', 'true');
        const sessionId = body.querySelector('#bookingSessionId');
        const sessionDate = body.querySelector('#bookingSessionDate');
        const sessionTime = body.querySelector('#bookingSessionTime');
        const sessionLabel = body.querySelector('#bookingSessionLabel');
        if (sessionId) sessionId.value = button.getAttribute('data-booking-session') || '';
        if (sessionDate) sessionDate.value = button.getAttribute('data-session-date') || '';
        if (sessionTime) sessionTime.value = button.getAttribute('data-session-time') || '';
        if (sessionLabel) sessionLabel.value = button.getAttribute('data-session-label') || '';
      });
    });
    update();
  }

  function escapeIcs(value) {
    return String(value || '')
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');
  }

  function formatIcsDate(date) {
    return date.getFullYear() + pad2(date.getMonth() + 1) + pad2(date.getDate()) +
      'T' + pad2(date.getHours()) + pad2(date.getMinutes()) + '00';
  }

  function downloadBookingCalendar(bookingId) {
    const booking = state.bookings.find(function (item) {
      return item.id === bookingId;
    });
    const experience = booking ? getExperience(booking.experienceId) : null;
    if (!booking || !experience) {
      showToast('找不到这条预约。', { warm: true });
      return;
    }
    if (!booking.sessionDate || !booking.sessionTime) {
      showToast('这条预约还没有具体场次，暂不能生成日历。', { warm: true });
      return;
    }
    const dateParts = booking.sessionDate.split('-').map(Number);
    const timeParts = booking.sessionTime.split(':').map(Number);
    if (dateParts.length !== 3 || timeParts.length !== 2) {
      showToast('场次日期格式异常。', { warm: true });
      return;
    }
    const start = new Date(dateParts[0], dateParts[1] - 1, dateParts[2], timeParts[0], timeParts[1]);
    const end = new Date(start.getTime() + (Number(experience.durationMinutes) || 120) * 60000);
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//GBA Heritage//Customer Demo//CN',
      'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:' + escapeIcs(booking.id) + '@gba-heritage.demo',
      'DTSTAMP:' + stamp,
      'DTSTART:' + formatIcsDate(start),
      'DTEND:' + formatIcsDate(end),
      'SUMMARY:' + escapeIcs('湾区非遗 · ' + experience.title),
      'LOCATION:' + escapeIcs(experience.address),
      'DESCRIPTION:' + escapeIcs(experience.description + '（演示预约，非真实占位）'),
      'STATUS:CONFIRMED',
      'BEGIN:VALARM',
      'TRIGGER:-PT1H',
      'ACTION:DISPLAY',
      'DESCRIPTION:' + escapeIcs(experience.title + ' 即将开始'),
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = '湾区非遗-' + experience.title + '.ics';
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1200);
    showToast('日历文件已生成，可导入手机日历。');
  }

  function showBookingSuccess(booking) {
    const experience = getExperience(booking.experienceId);
    if (!experience) {
      return;
    }
    renderExperiences();
    openSheet({
      eyebrow: 'BOOKING SAVED · LOCAL DEMO',
      title: '预约已记录',
      body:
        '<div class="booking-success">' +
          '<span class="booking-success-icon">' + icon('check') + '</span>' +
          '<h3>留好这个周末</h3>' +
          '<p>演示预约已保存到本机。正式上线后，这里会由后端锁定名额并发送确认通知。</p>' +
          '<div class="booking-success-card">' +
            '<strong>' + escapeHTML(experience.title) + '</strong>' +
            '<span>' + escapeHTML(getBookingSessionLabel(booking, experience)) + ' · ' + escapeHTML(experience.region) + '</span>' +
            '<span>' + escapeHTML(booking.contactName) + ' · ' + booking.quantity + ' 人 · ¥' +
              priceText(Number(experience.price) * booking.quantity) + '</span>' +
          '</div>' +
          '<button class="btn-primary" type="button" data-route="profile">查看我的预约</button>' +
          '<button class="btn-secondary" type="button" data-add-calendar="' + escapeAttr(booking.id) + '">' +
            icon('calendar') + '添加到日历</button>' +
          '<button class="btn-secondary" type="button" data-sheet-close>继续逛逛</button>' +
        '</div>'
    });
  }

  function handleBookingSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget instanceof HTMLFormElement ? event.currentTarget : event.target;
    if (!form || form.id !== 'bookingForm') {
      return;
    }
    const user = getCurrentUser();
    const experienceId = (form.querySelector('#bookingExperienceId') || {}).value || '';
    const experience = getExperience(experienceId);
    if (!user) {
      if (experience) {
        openLoginForIntent(state.route, { type: 'booking', experienceId: experience.id });
      }
      return;
    }
    if (!experience) {
      showToast('这场体验不存在。', { warm: true });
      return;
    }
    const nameInput = form.querySelector('#bookingName');
    const phoneInput = form.querySelector('#bookingPhone');
    const noteInput = form.querySelector('#bookingNote');
    const qtyInput = form.querySelector('#bookingQty');
    const sessionIdInput = form.querySelector('#bookingSessionId');
    const sessionDateInput = form.querySelector('#bookingSessionDate');
    const sessionTimeInput = form.querySelector('#bookingSessionTime');
    const sessionLabelInput = form.querySelector('#bookingSessionLabel');
    const name = nameInput ? nameInput.value.trim() : '';
    const phone = phoneInput ? phoneInput.value.replace(/\s/g, '') : '';
    const note = noteInput ? noteInput.value.trim() : '';
    const quantity = Math.max(1, Math.min(Number(qtyInput && qtyInput.value) || 1, 6));
    const sessions = getExperienceSessions(experience);
    const fallbackSession = sessions[0] || null;
    const sessionId = sessionIdInput && sessionIdInput.value
      ? sessionIdInput.value
      : (fallbackSession ? fallbackSession.id : '');
    const sessionDate = sessionDateInput && sessionDateInput.value
      ? sessionDateInput.value
      : (fallbackSession ? fallbackSession.date : '');
    const sessionTime = sessionTimeInput && sessionTimeInput.value
      ? sessionTimeInput.value
      : (fallbackSession ? fallbackSession.time : '');
    const sessionLabel = sessionLabelInput && sessionLabelInput.value
      ? sessionLabelInput.value
      : (fallbackSession ? fallbackSession.label + ' ' + fallbackSession.weekday : experience.nextSession);
    if (name.length < 2 || name.length > 24) {
      showToast('请填写 2–24 个字的联系人称呼。', { warm: true });
      if (nameInput) {
        nameInput.focus();
      }
      return;
    }
    if (!/^\+?[\d-]{6,20}$/.test(phone)) {
      showToast('请填写可联系到你的手机号。', { warm: true });
      if (phoneInput) {
        phoneInput.focus();
      }
      return;
    }
    const remaining = getExperienceRemaining(experience);
    if (quantity > remaining) {
      showToast('剩余名额不足，请减少人数。', { warm: true });
      return;
    }
    if (API_MODE) {
      apiCreateBooking({
        sessionId: sessionId,
        quantity: quantity,
        contactName: name,
        contactPhone: phone,
        note: note
      }, experience);
      return;
    }
    const booking = {
      id: uniqueId('booking'),
      experienceId: experience.id,
      userId: user.id,
      quantity: quantity,
      sessionId: sessionId,
      sessionDate: sessionDate,
      sessionTime: sessionTime,
      sessionLabel: sessionLabel,
      contactName: name,
      contactPhone: phone,
      note: note,
      status: 'confirmed',
      createdAt: Date.now()
    };
    state.bookings.unshift(booking);
    saveBookings();
    closeSheet();
    showBookingSuccess(booking);
  }

  function cancelBooking(bookingId) {
    const user = getCurrentUser();
    if (!user) {
      return;
    }
    if (API_MODE) {
      apiCancelBooking(bookingId);
      return;
    }
    const booking = state.bookings.find(function (item) {
      return item.id === bookingId && item.userId === user.id;
    });
    if (!booking) {
      return;
    }
    state.bookings = state.bookings.filter(function (item) {
      return item.id !== bookingId;
    });
    saveBookings();
    renderExperiences();
    renderProfile();
    showToast('预约已取消。');
  }

  /* ------------------------------------------------------------------------
     8. Profile renderers
     ------------------------------------------------------------------------ */
  function statusMeta(status) {
    if (status === 'approved') {
      return { label: '已通过', className: 'approved' };
    }
    if (status === 'rejected') {
      return { label: '已驳回', className: 'rejected' };
    }
    return { label: '待审核', className: 'pending' };
  }

  function aiReviewLabel(work) {
    if (work.aiStatus === 'flagged') {
      return {
        text: 'AI 初筛待复核',
        className: 'is-flagged'
      };
    }
    return {
      text: 'AI 初筛通过 · 待人工确认',
      className: ''
    };
  }

  function workItemHTML(work) {
    const status = statusMeta(work.status);
    const ai = aiReviewLabel(work);
    const date = work.timeLabel || formatDateLabel(work.createdAt);
    const pending = work.status === 'pending';

    return (
      '<article class="work-item" data-work-id="' + escapeAttr(work.id) + '">' +
        '<div class="work-media">' +
          artMarkup(work, {
            alt: work.name,
            label: work.region
          }) +
        '</div>' +
        '<div class="work-body">' +
          '<div class="work-top">' +
            '<h4 class="work-name">' + escapeHTML(work.name) + '</h4>' +
            '<span class="status-pill status-pill--' + status.className + '">' + status.label + '</span>' +
          '</div>' +
          '<p class="work-desc">' + escapeHTML(work.intro) + '</p>' +
          (pending
            ? '<span class="ai-review-label ' + ai.className + '"><i aria-hidden="true"></i>' + ai.text + '</span>'
            : (work.reviewNote
                ? '<p class="work-review-note">' + escapeHTML(work.reviewNote) + '</p>'
                : '')) +
          '<div class="work-meta">' +
            '<span>' + escapeHTML(work.region || '未填写地区') + '</span>' +
            '<span class="dot" aria-hidden="true"></span>' +
            '<span>' + escapeHTML(date || '演示作品') + '</span>' +
          '</div>' +
        '</div>' +
      '</article>'
    );
  }

  function emptyStateHTML(iconText, title, description) {
    return (
      '<div class="empty-state">' +
        '<span class="empty-state-icon" aria-hidden="true">' + escapeHTML(iconText) + '</span>' +
        '<strong>' + escapeHTML(title) + '</strong>' +
        '<p>' + escapeHTML(description) + '</p>' +
      '</div>'
    );
  }

  function historyListHTML(history) {
    if (!history.length) {
      return emptyStateHTML('◎', '还没有浏览记录', '去首页地图看看，点开任意非遗项目后，这里会留下你的足迹。');
    }
    return (
      '<div class="history-list">' +
        history.map(function (entry) {
          return (
            '<div class="history-item">' +
              '<span class="history-emoji" aria-hidden="true">' + escapeHTML(entry.emoji) + '</span>' +
              '<div class="history-copy">' +
                '<strong>' + escapeHTML(entry.title) + '</strong>' +
                '<span>' + escapeHTML(entry.meta) + '</span>' +
              '</div>' +
              '<span class="history-time">' + escapeHTML(formatTimeAgo(entry.at)) + '</span>' +
            '</div>'
          );
        }).join('') +
      '</div>'
    );
  }

  function likedPostsHTML(likedPosts) {
    if (!likedPosts.length) {
      return emptyStateHTML('♡', '还没有点赞的帖子', '去社区逛逛，给喜欢的手作留下一个赞。');
    }
    return (
      '<div class="liked-list">' +
        likedPosts.map(function (post) {
          return (
            '<button class="liked-item" type="button" data-open-post="' + escapeAttr(post.id) + '" ' +
              'aria-label="查看' + escapeAttr(post.nickname) + '的动态">' +
              '<span class="liked-avatar avatar--' + escapeAttr(avatarToneClass(post.avatarTone)) + '" aria-hidden="true">' +
                escapeHTML(firstCharacter(post.avatar || post.nickname)) +
              '</span>' +
              '<span class="liked-copy">' +
                '<strong>' + escapeHTML(post.nickname) + '</strong>' +
                '<span>' + escapeHTML(truncate(post.content, 30)) + '</span>' +
              '</span>' +
              '<span class="liked-count">' + icon('heart') + getPostLikes(post) + '</span>' +
            '</button>'
          );
        }).join('') +
      '</div>'
    );
  }

  function getCurrentUserPosts() {
    const user = getCurrentUser();
    if (!user) {
      return [];
    }
    return state.userPosts.filter(function (post) {
      return post.authorId === user.id;
    }).sort(function (a, b) {
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function getCurrentUserWorks() {
    const user = getCurrentUser();
    if (!user) {
      return [];
    }
    return state.works.filter(function (work) {
      return work.authorId === user.id;
    });
  }

  function getLikedPostsForCurrentUser() {
    return getAllPosts().filter(function (post) {
      return state.likedPosts.has(post.id) && post.status === 'approved';
    });
  }

  function regionOptionsHTML(selectedId) {
    return regions.map(function (region) {
      return '<option value="' + escapeAttr(region.id) + '"' +
        (region.id === selectedId ? ' selected' : '') + '>' +
        escapeHTML(region.name) + '</option>';
    }).join('');
  }

  function categoryOptionsHTML(selectedId) {
    return creatorCategories.map(function (category) {
      return '<option value="' + escapeAttr(category.id) + '"' +
        (category.id === selectedId ? ' selected' : '') + '>' +
        escapeHTML(category.name) + '</option>';
    }).join('');
  }

  function myPostsHTML(posts) {
    if (!posts.length) {
      return emptyStateHTML('✎', '还没有发布动态', '去社区记录一次练习，让审核通过后的作品被更多人看见。');
    }
    return (
      '<div class="my-post-list">' +
        posts.slice(0, 6).map(function (post) {
          const status = statusMeta(post.status);
          const review = aiReviewLabel(post);
          return (
            '<button class="my-post-row" type="button" data-open-post="' + escapeAttr(post.id) + '" ' +
              'aria-label="查看我的动态">' +
              '<span class="my-post-thumb">' +
                artMarkup(post, {
                  alt: post.imageCaption || '我的社区动态配图',
                  label: ''
                }) +
              '</span>' +
              '<span class="my-post-copy">' +
                '<span class="my-post-top">' +
                  '<span class="my-post-text">' + escapeHTML(truncate(post.content, 56)) + '</span>' +
                  '<span class="status-pill status-pill--' + status.className + '">' + status.label + '</span>' +
                '</span>' +
                '<span class="my-post-meta">' + escapeHTML(postTimeLabel(post)) + ' · ' +
                  getPostLikes(post) + ' 个赞 · ' + getCommentCount(post.id) + ' 条评论</span>' +
                (post.status === 'pending'
                  ? '<span class="ai-review-label ' + review.className + '"><i aria-hidden="true"></i>' +
                    review.text + '</span>'
                  : '') +
                (post.status === 'rejected' && post.reviewNote
                  ? '<span class="my-post-reject-note">' + escapeHTML(post.reviewNote) + '</span>'
                  : '') +
              '</span>' +
            '</button>'
          );
        }).join('') +
        (posts.length > 6
          ? '<p class="list-more-note">还有 ' + (posts.length - 6) + ' 条动态，请在社区查看。</p>'
          : '') +
      '</div>'
    );
  }

  function creatorStatusForProfile(user) {
    if (user.isCreator) {
      const ownWorks = getCurrentUserWorks();
      return {
        tone: 'approved',
        icon: 'sparkles',
        title: '认证创作者',
        description: '创作者中心已开放 · ' + ownWorks.length + ' 件作品',
        action: '进入创作者中心'
      };
    }
    const application = getApplicationForUser(user.id);
    if (application && application.status === 'pending') {
      return {
        tone: 'pending',
        icon: 'clock',
        title: '创作者认证审核中',
        description: application.aiStatus === 'flagged'
          ? 'AI 初筛命中待复核词，等待人工审核'
          : 'AI 初筛通过，等待人工确认',
        action: '查看申请进度'
      };
    }
    if (application && application.status === 'rejected') {
      return {
        tone: 'rejected',
        icon: 'edit',
        title: '创作者认证未通过',
        description: truncate(application.reviewNote || '请查看审核反馈并补充资料。', 48),
        action: '查看反馈并重新申请'
      };
    }
    return {
      tone: 'idle',
      icon: 'verified',
      title: '成为认证创作者',
      description: '提交作品集与创作计划，获得独立上传通道',
      action: '申请创作者认证'
    };
  }

  function creatorEntryCardHTML(user) {
    const verified = isVerifiedUser(user);
    const summary = verified
      ? creatorStatusForProfile(user)
      : {
          tone: 'idle',
          icon: 'shield',
          title: '先完成实名认证',
          description: '实名后再申请创作者，作品与体验才能进入审核与展示',
          action: '去实名认证'
        };
    return (
      '<section class="creator-entry-card creator-entry-card--' + summary.tone + '" aria-labelledby="creatorEntryTitle">' +
        '<span class="creator-entry-icon" aria-hidden="true">' + icon(summary.icon) + '</span>' +
        '<div class="creator-entry-copy">' +
          '<h3 id="creatorEntryTitle">' + escapeHTML(summary.title) + '</h3>' +
          '<p>' + escapeHTML(summary.description) + '</p>' +
        '</div>' +
        '<button class="creator-entry-action" type="button" ' +
          (verified ? 'data-route="creator"' : 'data-open-verification') + '>' +
          escapeHTML(summary.action) + icon('arrow-right', 'icon--small') +
        '</button>' +
      '</section>'
    );
  }

  function profileFooterHTML(user) {
    return (
      '<footer class="profile-footer">' +
        '<div class="profile-footer-actions">' +
          '<button class="footer-link" type="button" data-open-sources>' + icon('shield', 'icon--small') +
            '资料与图片来源</button>' +
          (user
            ? '<button class="footer-link footer-link--danger" type="button" data-logout>' +
              icon('logout', 'icon--small') + '退出登录</button>'
            : '') +
        '</div>' +
        (isPublicDemo()
          ? ''
          : '<button class="version-trigger" type="button" data-version-trigger ' +
            'aria-label="版本信息，连续轻点五次可进入演示审核中心">' +
            '<span class="version-dot" aria-hidden="true"></span>' +
            '<span>湾区非遗 · v5.1.0</span>' +
            '<span class="version-dot" aria-hidden="true"></span>' +
          '</button>') +
        '<p>' + (API_MODE
          ? '在线模式 · 账号与内容保存在服务端'
          : '纯静态演示 · 账号与内容仅保存在本机浏览器') + '</p>' +
        legalLinksHTML() +
      '</footer>'
    );
  }

  function profileQuickActionsHTML(user, liked, bookings, orders) {
    const cartCount = getCartCount();
    const orderList = Array.isArray(orders) ? orders : getCurrentUserOrders();
    return (
      '<section class="profile-quick-grid" aria-label="我的快捷入口">' +
        '<button class="profile-quick profile-quick--order" type="button" data-open-orders>' +
          '<span class="profile-quick-icon">' + icon('cart') + '</span>' +
          '<span class="profile-quick-copy"><strong>我的订单</strong><small>' +
            (orderList.length ? orderList.length + ' 笔订单' : '下单后可查') + '</small></span>' +
          '<b class="profile-quick-count">' + (orderList.length || '—') + '</b>' +
        '</button>' +
        '<button class="profile-quick profile-quick--booking" type="button" data-scroll-profile="#profileBookings">' +
          '<span class="profile-quick-icon">' + icon('calendar') + '</span>' +
          '<span class="profile-quick-copy"><strong>我的预约</strong><small>' +
            (bookings.length ? bookings.length + ' 场待出发' : '还没有预约') + '</small></span>' +
          '<b class="profile-quick-count" id="profileBookingsQuickCount">' +
            (bookings.length ? bookings.length : '—') + '</b>' +
        '</button>' +
        '<button class="profile-quick profile-quick--cart" type="button" data-open-cart>' +
          '<span class="profile-quick-icon">' + icon('cart') + '</span>' +
          '<span class="profile-quick-copy"><strong>采购车</strong><small id="profileCartQuickTotal">' +
            (cartCount === 0 ? '还没有选材料' : '¥' + priceText(getCartTotal())) + '</small></span>' +
          '<b class="profile-quick-count" id="profileCartQuickCount">' +
            (cartCount === 0 ? '空' : cartCount + ' 件') + '</b>' +
        '</button>' +
        '<button class="profile-quick profile-quick--like" type="button" data-scroll-profile="#profileLikes">' +
          '<span class="profile-quick-icon">' + icon('heart') + '</span>' +
          '<span class="profile-quick-copy"><strong>我的点赞</strong><small>' +
            (liked.length ? '喜欢的社区手作' : '去社区看看') + '</small></span>' +
          '<b class="profile-quick-count">' + liked.length + '</b>' +
        '</button>' +
        '<button class="profile-quick profile-quick--creator" type="button" data-route="creator">' +
          '<span class="profile-quick-icon">' + icon(user.isCreator ? 'sparkles' : 'verified') + '</span>' +
          '<span class="profile-quick-copy"><strong>' + (user.isCreator ? '创作者中心' : '创作者认证') +
            '</strong><small>' + (user.isCreator ? '作品与审核' : '开通独立通道') + '</small></span>' +
          '<b class="profile-quick-count">' + icon('chevron-left', 'profile-quick-chevron') + '</b>' +
        '</button>' +
      '</section>'
    );
  }

  function bookingsHTML(bookings) {
    if (!bookings.length) {
      return (
        '<div class="profile-booking-empty">' +
          '<span>' + icon('calendar') + '</span>' +
          '<div><strong>还没有预约</strong><p>去首页看看这周末有什么可以上手的体验。</p></div>' +
          '<button class="text-link" type="button" data-route="home">去看看' + icon('arrow-right', 'icon--small') + '</button>' +
        '</div>'
      );
    }
    return (
      '<div class="profile-booking-list">' +
        bookings.slice(0, 4).map(function (booking) {
          const experience = getExperience(booking.experienceId);
          if (!experience) {
            return '';
          }
          return (
            '<article class="profile-booking-card">' +
              '<div class="profile-booking-media">' +
                artMarkup(
                  { image: experience.image, emoji: '✦', tone: 'jade', imageCaption: experience.category },
                  { alt: experience.title, label: '' }
                ) +
              '</div>' +
              '<div class="profile-booking-copy">' +
                '<div class="profile-booking-top">' +
                  '<h4>' + escapeHTML(experience.title) + '</h4>' +
                  '<span class="status-pill status-pill--approved">已预约</span>' +
                '</div>' +
                '<p>' + icon('calendar') + escapeHTML(getBookingSessionLabel(booking, experience)) +
                  '<span>' + booking.quantity + ' 人</span></p>' +
                '<p>' + icon('pin') + escapeHTML(experience.region) +
                  '<span>¥' + priceText(Number(experience.price) * booking.quantity) + '</span></p>' +
                '<div class="booking-card-actions">' +
                  '<button class="booking-calendar" type="button" data-add-calendar="' +
                    escapeAttr(booking.id) + '">加入日历</button>' +
                  '<button class="booking-cancel" type="button" data-cancel-booking="' +
                    escapeAttr(booking.id) + '">取消预约</button>' +
                '</div>' +
              '</div>' +
            '</article>'
          );
        }).join('') +
      '</div>'
    );
  }

  function profileMenuHTML(user) {
    return (
      '<section class="profile-menu-card" aria-label="账号与资料设置">' +
        '<button class="profile-menu-row" type="button" data-open-verification>' +
          '<span class="profile-menu-icon">' + icon('shield') + '</span>' +
          '<span><strong>实名认证</strong><small>' + escapeHTML(verificationLabel(user)) +
            ' · 申请创作者与发布作品的前置条件</small></span>' +
          icon('chevron-left', 'profile-menu-chevron') +
        '</button>' +
        '<button class="profile-menu-row" type="button" data-open-orders>' +
          '<span class="profile-menu-icon">' + icon('cart') + '</span>' +
          '<span><strong>我的订单</strong><small>订单状态、演示支付与售后</small></span>' +
          icon('chevron-left', 'profile-menu-chevron') +
        '</button>' +
        '<button class="profile-menu-row" type="button" data-open-profile-edit>' +
          '<span class="profile-menu-icon">' + icon('edit') + '</span>' +
          '<span><strong>编辑资料</strong><small>昵称、地区与个人简介</small></span>' +
          icon('chevron-left', 'profile-menu-chevron') +
        '</button>' +
        '<button class="profile-menu-row" type="button" data-open-account>' +
          '<span class="profile-menu-icon">' + icon('settings') + '</span>' +
          '<span><strong>账号与安全</strong><small>' + escapeHTML(providerLabel(user.provider)) +
            ' · 本地演示会话</small></span>' +
          icon('chevron-left', 'profile-menu-chevron') +
        '</button>' +
        '<button class="profile-menu-row" type="button" data-open-sources>' +
          '<span class="profile-menu-icon">' + icon('shield') + '</span>' +
          '<span><strong>资料与图片来源</strong><small>公开资料、Pexels 署名与使用边界</small></span>' +
          icon('chevron-left', 'profile-menu-chevron') +
        '</button>' +
        a11yToggleRowHTML() +
      '</section>'
    );
  }

  function openVerificationSheet() {
    const user = getCurrentUser();
    if (!user) {
      openLoginForIntent('profile', { type: 'verify' });
      return;
    }
    const verified = user.verificationStatus === 'verified';
    openSheet({
      eyebrow: 'IDENTITY · 实名认证',
      title: '实名认证',
      body:
        '<div class="verify-status verify-status--' + escapeAttr(user.verificationStatus || 'unverified') + '">' +
          '<span class="verify-status-icon">' + icon('shield') + '</span>' +
          '<div><strong>' + escapeHTML(verificationLabel(user)) + '</strong>' +
            '<p>' + (verified
              ? '已完成演示实名，可申请创作者认证与发布内容。'
              : '完成实名后才能申请成为认证创作者，发布作品与体验。') + '</p></div>' +
        '</div>' +
        (verified
          ? '<p class="verify-done">认证姓名：' + escapeHTML(user.realName || user.nickname) +
            '<br>认证时间：' + escapeHTML(formatDateTime(user.verifiedAt)) + '</p>' +
            '<button class="btn-secondary" type="button" data-sheet-close>关闭</button>'
          : '<form class="verify-form" id="verificationForm" novalidate>' +
              '<label class="form-field"><span>真实姓名</span>' +
                '<input class="text-input" id="verifyRealName" type="text" maxlength="24" ' +
                  'placeholder="用于演示认证"></label>' +
              '<label class="form-field"><span>证件尾号 <em class="optional">仅 4 位</em></span>' +
                '<input class="text-input" id="verifyIdLast4" type="text" inputmode="numeric" maxlength="4" ' +
                  'placeholder="例如 1024"></label>' +
              '<label class="verify-consent"><input type="checkbox" id="verifyConsent">' +
                '<span>我同意平台在演示环境保存认证状态；正式环境需接入证件核验与隐私授权。</span></label>' +
              '<p class="auth-demo-note">' + icon('shield') +
                '演示认证提交后即时通过；不会上传真实证件，也不会调用第三方核验。</p>' +
              '<button class="btn-primary" type="submit">提交演示认证</button>' +
            '</form>')
    });
  }

  function handleVerificationSubmit(event) {
    event.preventDefault();
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.id !== 'verificationForm') {
      return;
    }
    const user = getCurrentUser();
    if (!user) {
      return;
    }
    const realNameInput = form.querySelector('#verifyRealName');
    const idInput = form.querySelector('#verifyIdLast4');
    const consentInput = form.querySelector('#verifyConsent');
    const realName = safeString(realNameInput ? realNameInput.value : '').trim();
    const idLast4 = safeString(idInput ? idInput.value : '').replace(/\D/g, '');
    const consent = Boolean(consentInput && consentInput.checked);
    if (realName.length < 2) {
      showToast('请填写真实姓名。', { warm: true });
      return;
    }
    if (!/^\d{4}$/.test(idLast4)) {
      showToast('请填写证件尾号 4 位数字。', { warm: true });
      return;
    }
    if (!consent) {
      showToast('请先勾选认证授权。', { warm: true });
      return;
    }
    if (API_MODE) {
      apiSubmitVerification({ realName: realName, idLast4: idLast4 });
      return;
    }
    user.realName = realName;
    user.verificationStatus = 'verified';
    user.verifiedAt = Date.now();
    saveAccounts();
    closeSheet({ restoreFocus: false });
    showToast('演示实名已通过，可以申请创作者认证。');
    if (state.route === 'profile') {
      renderProfile();
    }
    if (state.route === 'creator') {
      renderCreatorCenter();
    }
  }

  function openProfileEditSheet() {
    const user = getCurrentUser();
    if (!user) {
      openLoginForIntent('profile', null);
      return;
    }
    openSheet({
      eyebrow: 'PROFILE SETTINGS · 资料',
      title: '编辑我的资料',
      body:
        '<form class="profile-edit-form" id="profileEditForm" novalidate>' +
          '<div class="profile-edit-avatar">' +
            '<span class="profile-avatar ' + (user.isCreator ? 'profile-avatar--creator' : '') + '">' +
              escapeHTML(user.avatar) + '</span>' +
            '<div><strong>' + escapeHTML(user.nickname) + '</strong>' +
              '<span>' + escapeHTML(providerLabel(user.provider)) + '</span></div>' +
          '</div>' +
          '<label class="form-field">' +
            '<span>昵称 <em class="optional">2–16 个字</em></span>' +
            '<input class="text-input" id="profileNickname" type="text" maxlength="16" ' +
              'value="' + escapeAttr(user.nickname) + '">' +
          '</label>' +
          '<label class="form-field">' +
            '<span>常驻地区</span>' +
            '<select class="text-input" id="profileRegion">' + regionOptionsHTML(user.regionId) + '</select>' +
          '</label>' +
          '<label class="form-field">' +
            '<span>个人简介 <em class="optional">最多 120 字</em></span>' +
            '<textarea class="text-area text-area--small" id="profileBio" maxlength="120" ' +
              'placeholder="说说你和手艺的关系">' + escapeHTML(user.bio || '') + '</textarea>' +
          '</label>' +
          '<button class="btn-primary" type="submit">保存资料</button>' +
          '<p class="auth-demo-note">资料只保存在本机浏览器；认证身份不会被此表单改变。</p>' +
        '</form>'
    });
  }

  function handleProfileEditSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget instanceof HTMLFormElement ? event.currentTarget : event.target;
    if (!form || form.id !== 'profileEditForm') {
      return;
    }
    const user = getCurrentUser();
    if (!user) {
      return;
    }
    const nicknameInput = form.querySelector('#profileNickname');
    const regionInput = form.querySelector('#profileRegion');
    const bioInput = form.querySelector('#profileBio');
    const nickname = nicknameInput ? nicknameInput.value.trim() : '';
    const regionId = regionInput ? regionInput.value : '';
    const bio = bioInput ? bioInput.value.trim() : '';
    const region = regions.find(function (item) {
      return item.id === regionId;
    });
    if (nickname.length < 2 || nickname.length > 16) {
      showToast('昵称需要 2–16 个字。', { warm: true });
      if (nicknameInput) {
        nicknameInput.focus();
      }
      return;
    }
    if (bio.length > 120) {
      showToast('简介最多 120 个字。', { warm: true });
      return;
    }
    if (API_MODE) {
      apiSubmitProfileEdit(region ? region.id : '', nickname, bio);
      return;
    }
    user.nickname = nickname;
    user.avatar = firstCharacter(nickname);
    user.bio = bio;
    if (region) {
      user.regionId = region.id;
    }
    saveAccounts();
    let postsChanged = false;
    state.userPosts.forEach(function (post) {
      if (post.authorId === user.id) {
        post.nickname = user.nickname;
        post.avatar = user.avatar;
        postsChanged = true;
      }
    });
    if (postsChanged) {
      writeJSON(STORAGE.posts, state.userPosts);
    }
    let worksChanged = false;
    state.works.forEach(function (work) {
      if (work.authorId === user.id) {
        work.authorName = user.nickname;
        worksChanged = true;
      }
    });
    if (worksChanged) {
      writeJSON(STORAGE.works, state.works);
    }
    let commentsChanged = false;
    state.comments.forEach(function (comment) {
      if (comment.authorId === user.id) {
        comment.nickname = user.nickname;
        comment.avatar = user.avatar;
        commentsChanged = true;
      }
    });
    if (commentsChanged) {
      writeJSON(STORAGE.comments, state.comments);
    }
    closeSheet();
    renderProfile();
    showToast('资料已保存。');
  }

  function openAccountSheet() {
    const user = getCurrentUser();
    if (!user) {
      return;
    }
    const metaLine = publicDemoAccountMeta(user);
    openSheet({
      eyebrow: 'ACCOUNT & SECURITY · DEMO',
      title: '账号与安全',
      body:
        '<div class="account-sheet">' +
          '<div class="account-sheet-head">' +
            '<span class="profile-avatar">' + escapeHTML(user.avatar) + '</span>' +
            '<div><strong>' + escapeHTML(user.nickname) + '</strong>' +
              '<span>' + escapeHTML(metaLine) + ' · ' + escapeHTML(providerLabel(user.provider)) + '</span></div>' +
          '</div>' +
          '<div class="account-sheet-note">' + icon('shield') +
            '<p>当前是纯静态演示会话。真实微信网页版需由后端完成 OAuth、短信和 RBAC，不能把本页当作真实登录。</p>' +
          '</div>' +
          '<div class="account-sheet-actions">' +
            '<button class="btn-secondary" type="button" data-switch-account>切换账号</button>' +
            '<button class="btn-secondary account-danger" type="button" data-logout>退出登录</button>' +
          '</div>' +
        '</div>'
    });
  }

  function guestProfileHTML() {
    return (
      '<div class="guest-stack">' +
        '<section class="profile-hero profile-hero--guest" aria-label="游客状态">' +
          '<div class="profile-top">' +
            '<div class="profile-avatar profile-avatar--guest" aria-hidden="true">访</div>' +
            '<div class="profile-identity">' +
              '<div class="profile-identity-row">' +
                '<h2>湾区访客</h2>' +
                '<span class="demo-badge">游客模式</span>' +
              '</div>' +
              '<p>登录后，把手艺和足迹放进自己的行囊。</p>' +
            '</div>' +
            '<span class="profile-code">VISITOR</span>' +
          '</div>' +
          '<p class="guest-note">当前可自由浏览地图、项目与社区公开内容。点赞、发布和创作者认证需要登录。</p>' +
          '<button class="btn-primary guest-login-cta" type="button" data-login-open>' +
            icon('wechat') + '登录 / 注册' +
          '</button>' +
          '<p class="auth-inline-hint">微信演示通道 · 手机号 + 验证码</p>' +
        '</section>' +
        '<div class="guest-benefits">' +
          '<div class="guest-benefit"><span>' + icon('heart') + '</span><strong>收藏喜欢</strong><p>登录后点赞会跟随账号保存</p></div>' +
          '<div class="guest-benefit"><span>' + icon('community') + '</span><strong>发布手作</strong><p>内容经 AI 初筛与人工审核后公开</p></div>' +
          '<div class="guest-benefit"><span>' + icon('verified') + '</span><strong>认证创作者</strong><p>申请通过后解锁独立创作通道</p></div>' +
        '</div>' +
        '<section class="profile-block" aria-labelledby="guestHistoryTitle">' +
          '<div class="block-heading">' +
            '<h3 id="guestHistoryTitle">' + icon('pin') + '浏览历史</h3>' +
            '<span class="block-count">' + state.history.length + ' 次到访</span>' +
          '</div>' +
          historyListHTML(state.history) +
        '</section>' +
        '<section class="profile-block" aria-labelledby="guestLikedTitle">' +
          '<div class="block-heading">' +
            '<h3 id="guestLikedTitle">' + icon('heart') + '点赞列表</h3>' +
            '<span class="block-count">登录后可见</span>' +
          '</div>' +
          '<div class="locked-state">' + icon('lock') +
            '<p>登录后查看你点过赞的社区帖子。</p>' +
            '<button class="text-link" type="button" data-login-open>去登录' + icon('arrow-right', 'icon--small') + '</button>' +
          '</div>' +
        '</section>' +
        '<section class="profile-block" id="favoritesSection" aria-labelledby="guestFavoritesTitle">' +
          '<div class="block-heading">' +
            '<h3 id="guestFavoritesTitle">' + icon('heart') + '我的收藏</h3>' +
            '<span class="block-count">登录后可用</span>' +
          '</div>' +
          '<div class="locked-state">' + icon('lock') +
            '<p>登录后可以收藏非遗项目、材料包和体验。</p>' +
            '<button class="text-link" type="button" data-login-open>去登录' + icon('arrow-right', 'icon--small') + '</button>' +
          '</div>' +
        '</section>' +
        '<section class="profile-menu-card" aria-label="无障碍设置">' + a11yToggleRowHTML() + '</section>' +
        profileFooterHTML(null) +
      '</div>'
    );
  }

  function renderProfile() {
    if (!els.profileContent) {
      return;
    }
    const user = getCurrentUser();
    if (!user) {
      els.profileContent.innerHTML = guestProfileHTML();
      return;
    }

    const myPosts = getCurrentUserPosts();
    const liked = getLikedPostsForCurrentUser();
    const bookings = getCurrentUserBookings();
    const orders = getCurrentUserOrders();
    const provider = providerLabel(user.provider);
    const metaLine = publicDemoAccountMeta(user);
    const bioLine = user.bio
      || (user.provider === 'phone'
        ? '在湾区，慢慢做点喜欢的手艺。'
        : '从演示通道进入的湾区手作人。');
    const creatorBadge = user.isCreator
      ? '<span class="creator-badge">' + icon('verified') + '认证创作者</span>'
      : '';

    els.profileContent.innerHTML =
      '<section class="profile-hero" aria-label="账号与数据概览">' +
        '<div class="profile-top">' +
          '<div class="profile-avatar ' + (user.isCreator ? 'profile-avatar--creator' : '') + '" aria-hidden="true">' +
            escapeHTML(user.avatar) +
          '</div>' +
          '<div class="profile-identity">' +
            '<div class="profile-identity-row">' +
              '<h2>' + escapeHTML(user.nickname) + '</h2>' +
              '<span class="demo-badge">' + escapeHTML(provider) + '</span>' +
              '<span class="role-badge">' + escapeHTML(roleLabel()) + '</span>' +
              creatorBadge +
            '</div>' +
            '<p>' + escapeHTML(bioLine) + '</p>' +
            '<button class="verification-pill verification-pill--' +
              escapeAttr(user.verificationStatus || 'unverified') + '" type="button" data-open-verification>' +
              icon('shield', 'icon--small') + escapeHTML(verificationLabel(user)) +
              (user.verificationStatus === 'verified' ? '' : icon('arrow-right', 'icon--small')) +
            '</button>' +
          '</div>' +
          '<span class="profile-code">' + (user.isCreator ? 'GBA · CR' : 'GBA · MEMBER') + '</span>' +
        '</div>' +
        '<p class="profile-account-meta">' + escapeHTML(metaLine) + '</p>' +
        '<div class="mini-stats mini-stats--4" aria-label="账号数据">' +
          '<div class="mini-stat"><strong>' + state.history.length + '</strong><span>浏览项目</span></div>' +
          '<div class="mini-stat"><strong>' + orders.length + '</strong><span>我的订单</span></div>' +
          '<div class="mini-stat"><strong>' + bookings.length + '</strong><span>我的预约</span></div>' +
          '<div class="mini-stat"><strong>' + liked.length + '</strong><span>点赞帖子</span></div>' +
        '</div>' +
      '</section>' +
      profileQuickActionsHTML(user, liked, bookings, orders) +
      creatorEntryCardHTML(user) +
      '<section class="profile-block" id="profileOrders" aria-labelledby="profileOrdersTitle">' +
        '<div class="block-heading">' +
          '<h3 id="profileOrdersTitle">' + icon('cart') + '我的订单</h3>' +
          '<span class="block-count">' + (orders.length ? orders.length + ' 笔' : '待下单') + '</span>' +
        '</div>' +
        (orders.length
          ? '<div class="profile-orders">' + orders.slice(0, 3).map(orderCardHTML).join('') + '</div>' +
            (orders.length > 3
              ? '<button class="block-more" type="button" data-open-orders>查看全部 ' + orders.length + ' 笔订单</button>'
              : '')
          : '<div class="profile-booking-empty"><span>' + icon('cart') + '</span>' +
            '<div><strong>还没有订单</strong><p>挑一份材料包，体验从材料到成品的完整过程。</p></div>' +
            '<button class="text-link" type="button" data-route="mall">去商城' +
            icon('arrow-right', 'icon--small') + '</button></div>') +
      '</section>' +
      '<section class="profile-block" id="profileBookings" aria-labelledby="profileBookingsTitle">' +
        '<div class="block-heading">' +
          '<h3 id="profileBookingsTitle">' + icon('calendar') + '我的预约</h3>' +
          '<span class="block-count">' + (bookings.length ? bookings.length + ' 场' : '待出发') + '</span>' +
        '</div>' +
        bookingsHTML(bookings) +
      '</section>' +
      '<section class="profile-block" aria-labelledby="myPostsTitle">' +
        '<div class="block-heading">' +
          '<h3 id="myPostsTitle">' + icon('community') + '我的发布</h3>' +
          '<span class="block-count">' + myPosts.length + ' 条动态</span>' +
        '</div>' +
        myPostsHTML(myPosts) +
      '</section>' +
      '<section class="profile-block" id="profileLikes" aria-labelledby="likedTitle">' +
        '<div class="block-heading">' +
          '<h3 id="likedTitle">' + icon('heart') + '点赞列表</h3>' +
          '<span class="block-count">' + liked.length + ' 条喜欢</span>' +
        '</div>' +
        likedPostsHTML(liked) +
      '</section>' +
      favoritesSectionHTML() +
      '<section class="profile-block" aria-labelledby="historyTitle">' +
        '<div class="block-heading">' +
          '<h3 id="historyTitle">' + icon('pin') + '浏览历史</h3>' +
          '<span class="block-count">' + state.history.length + ' 次到访</span>' +
        '</div>' +
        historyListHTML(state.history) +
      '</section>' +
      profileMenuHTML(user) +
      profileFooterHTML(user);
  }

  /* ------------------------------------------------------------------------
     8.0 Search
     ------------------------------------------------------------------------ */
  function getPostRegionId(post) {
    const location = safeString(post && post.location);
    const found = regions.find(function (region) {
      return location.indexOf(region.name) >= 0;
    });
    return found ? found.id : '';
  }

  function matchesSearch(text, query) {
    return !query || String(text || '').toLowerCase().indexOf(query.toLowerCase()) >= 0;
  }

  function searchProjectItems(regionId, query) {
    const items = [];
    regions.forEach(function (region) {
      region.projects.forEach(function (project) {
        if (regionId !== 'all' && region.id !== regionId) {
          return;
        }
        const haystack = [
          project.name, project.displayName, project.category, project.intro, project.detail,
          region.name, project.heritageLevel
        ].join(' ');
        if (matchesSearch(haystack, query)) {
          items.push({ kind: 'project', data: project, region: region });
        }
      });
    });
    return items;
  }

  function searchProductItems(regionId, query) {
    if (regionId !== 'all') {
      return [];
    }
    return products.filter(function (product) {
      return matchesSearch([
        product.name, product.description, product.category, product.difficulty,
        product.searchKeyword, product.badge
      ].join(' '), query);
    }).map(function (product) {
      return { kind: 'product', data: product };
    });
  }

  function searchExperienceItems(regionId, query) {
    return experiences.filter(function (experience) {
      if (regionId !== 'all' && experience.regionId !== regionId) {
        return false;
      }
      return matchesSearch([
        experience.title, experience.subtitle, experience.category, experience.region,
        experience.description, experience.host, experience.hostRole
      ].join(' '), query);
    }).map(function (experience) {
      return { kind: 'experience', data: experience };
    });
  }

  function searchPostItems(regionId, query) {
    return getVisiblePosts(false).filter(function (post) {
      if (regionId !== 'all' && getPostRegionId(post) !== regionId) {
        return false;
      }
      return matchesSearch([
        post.content, post.topic, post.nickname, post.location, post.imageCaption
      ].join(' '), query);
    }).map(function (post) {
      return { kind: 'post', data: post };
    });
  }

  function collectSearchResults() {
    const type = state.searchType;
    const region = state.searchRegion;
    const query = state.searchQuery.trim();
    let items = [];
    if (type === 'all' || type === 'projects') {
      items = items.concat(searchProjectItems(region, query));
    }
    if (type === 'all' || type === 'products') {
      items = items.concat(searchProductItems(region, query));
    }
    if (type === 'all' || type === 'experiences') {
      items = items.concat(searchExperienceItems(region, query));
    }
    if (type === 'all' || type === 'posts') {
      items = items.concat(searchPostItems(region, query));
    }
    if (!query && type === 'all') {
      const experiencesOnly = items.filter(function (item) { return item.kind === 'experience'; });
      const projectsOnly = items.filter(function (item) { return item.kind === 'project'; }).slice(0, 4);
      const productsOnly = items.filter(function (item) { return item.kind === 'product'; }).slice(0, 3);
      const postsOnly = items.filter(function (item) { return item.kind === 'post'; }).slice(0, 2);
      items = experiencesOnly.concat(projectsOnly, productsOnly, postsOnly);
    }
    return items;
  }

  function searchResultHTML(item) {
    const data = item.data;
    if (item.kind === 'project') {
      return (
        '<div class="search-result-wrap">' +
        '<button class="search-result" type="button" data-search-project="' + escapeAttr(data.id) + '">' +
          '<span class="search-result-media">' +
            artMarkup(data, { alt: projectDisplayName(data), preferThumb: true, label: projectIsStub(data) && !safeImageUrl(data.image) ? '资料待补充' : (data.category || '') }) +
          '</span>' +
          '<span class="search-result-copy">' +
            '<span class="search-result-kicker">非遗项目 · ' + escapeHTML(item.region.name) + '</span>' +
            '<strong>' + escapeHTML(projectDisplayName(data)) + '</strong>' +
            '<span class="search-result-desc">' + escapeHTML(truncate(projectIntroText(data), 52)) + '</span>' +
            '<span class="search-result-meta">' + escapeHTML(projectLevelSummary(data) || '资料待补充') +
              (projectIsStub(data) ? ' · 资料待补充' : '') + '</span>' +
          '</span>' +
          '<span class="search-result-arrow">' + icon('arrow-right') + '</span>' +
        '</button>' +
        '<button class="search-result-map" type="button" data-map-view data-map-view-id="' + escapeAttr(data.id) +
          '" aria-label="在地图上查看' + escapeAttr(projectDisplayName(data)) + '">' + icon('pin') + '地图</button>' +
        '</div>'
      );
    }
    if (item.kind === 'product') {
      return (
        '<button class="search-result" type="button" data-search-product="' + escapeAttr(data.id) + '">' +
          '<span class="search-result-media">' +
            artMarkup(data, { alt: data.name, label: '' }) +
          '</span>' +
          '<span class="search-result-copy">' +
            '<span class="search-result-kicker">材料包 · ' + escapeHTML(data.difficulty || '入门') + '</span>' +
            '<strong>' + escapeHTML(data.name) + '</strong>' +
            '<span class="search-result-desc">' + escapeHTML(truncate(data.description, 52)) + '</span>' +
            '<span class="search-result-price">¥' + priceText(data.price) + '</span>' +
          '</span>' +
          '<span class="search-result-arrow">' + icon('arrow-right') + '</span>' +
        '</button>'
      );
    }
    if (item.kind === 'experience') {
      return (
        '<button class="search-result" type="button" data-search-experience="' + escapeAttr(data.id) + '">' +
          '<span class="search-result-media">' +
            artMarkup(
              { image: data.image, emoji: '✦', tone: 'jade', imageCaption: data.category },
              { alt: data.title, label: '' }
            ) +
          '</span>' +
          '<span class="search-result-copy">' +
            '<span class="search-result-kicker">周末体验 · ' + escapeHTML(data.region) + '</span>' +
            '<strong>' + escapeHTML(data.title) + '</strong>' +
            '<span class="search-result-desc">' + escapeHTML(data.nextSession) + ' · ' +
              escapeHTML(data.duration) + '</span>' +
            '<span class="search-result-price">¥' + priceText(data.price) + ' / 人</span>' +
          '</span>' +
          '<span class="search-result-arrow">' + icon('arrow-right') + '</span>' +
        '</button>'
      );
    }
    const post = data;
    return (
      '<button class="search-result search-result--post" type="button" data-search-post="' +
        escapeAttr(post.id) + '">' +
        '<span class="search-result-avatar avatar--' + escapeAttr(avatarToneClass(post.avatarTone)) + '">' +
          escapeHTML(firstCharacter(post.avatar || post.nickname)) +
        '</span>' +
        '<span class="search-result-copy">' +
          '<span class="search-result-kicker">社区动态 · ' + escapeHTML(post.location || '湾区') + '</span>' +
          '<strong>' + escapeHTML(post.nickname) + '</strong>' +
          '<span class="search-result-desc">' + escapeHTML(truncate(post.content, 72)) + '</span>' +
          '<span class="search-result-meta">' + icon('heart') + getPostLikes(post) +
            ' · ' + icon('community') + getCommentCount(post.id) + '</span>' +
        '</span>' +
        '<span class="search-result-arrow">' + icon('arrow-right') + '</span>' +
      '</button>'
    );
  }

  function renderSearchResults() {
    const resultsBox = document.getElementById('searchResults');
    const summary = document.getElementById('searchSummary');
    const clearButton = document.getElementById('searchClear');
    const regionWrap = document.getElementById('searchRegionWrap');
    if (!resultsBox) {
      return;
    }
    if (clearButton) {
      clearButton.hidden = !state.searchQuery.trim();
    }
    if (regionWrap) {
      regionWrap.hidden = state.searchType === 'products';
    }
    const results = collectSearchResults();
    if (summary) {
      summary.textContent = state.searchQuery.trim()
        ? '找到 ' + results.length + ' 个结果'
        : '精选推荐 · ' + results.length + ' 个';
    }
    if (results.length) {
      const visible = results.slice(0, SEARCH_RESULT_RENDER_LIMIT);
      resultsBox.innerHTML = visible.map(searchResultHTML).join('') +
        (results.length > visible.length
          ? '<p class="section-note search-more-note">已显示前 ' + visible.length + ' 条（共 ' +
            results.length + ' 条）；输入更精确的关键词可缩小范围。</p>'
          : '');
    } else {
      resultsBox.innerHTML = emptyStateHTML('⌕', '没有找到匹配的内容', '试试更短的关键词，或切换「全部 / 非遗项目 / 材料包 / 体验」。');
    }
  }

  function renderSearchPage() {
    if (!els.searchContent) {
      return;
    }
    const query = state.searchQuery;
    els.searchContent.innerHTML =
      '<div class="search-page-inner">' +
        '<div class="search-banner">' +
          '<img src="' + escapeAttr(embeddedAssetUrl('assets/images/opera-stage.webp')) + '" alt="">' +
          '<div class="search-banner-copy">' +
            '<p class="eyebrow eyebrow--light">GREATER BAY AREA · HERITAGE</p>' +
            '<h2>大湾区非遗<br><em>一湾连三地，手艺聚同心</em></h2>' +
            '<span>' + dataRegionCount() + ' 城 · ' + dataProjectTotal() + ' 项非遗 · ' +
              dataExperienceCount() + ' 场周末体验</span>' +
          '</div>' +
        '</div>' +
        '<div class="search-field-wrap">' +
          '<label class="search-field" for="globalSearchInput">' +
            icon('search') +
            '<input id="globalSearchInput" type="search" autocomplete="off" enterkeyhint="search" ' +
              'placeholder="搜索非遗项目、材料包、体验或社区" value="' + escapeAttr(query) + '">' +
            '<button class="search-clear" id="searchClear" type="button" data-search-clear ' +
              'aria-label="清除搜索"' + (query.trim() ? '' : ' hidden') + '>' + icon('close') + '</button>' +
          '</label>' +
        '</div>' +
        '<div class="search-scopes" id="searchScopes" role="group" aria-label="搜索范围">' +
          SEARCH_TYPES.map(function (type) {
            const active = state.searchType === type.id;
            return '<button class="search-scope' + (active ? ' is-active' : '') + '" type="button" ' +
              'data-search-type="' + type.id + '" aria-pressed="' + String(active) + '">' +
              escapeHTML(type.label) + '</button>';
          }).join('') +
        '</div>' +
        '<div class="search-region-wrap" id="searchRegionWrap">' +
          '<div class="search-region-scroll" role="group" aria-label="按地区筛选">' +
            '<button class="search-region' + (state.searchRegion === 'all' ? ' is-active' : '') +
              '" type="button" data-search-region="all" aria-pressed="' +
              String(state.searchRegion === 'all') + '">全部地区</button>' +
            regions.map(function (region) {
              return '<button class="search-region' + (state.searchRegion === region.id ? ' is-active' : '') +
                '" type="button" data-search-region="' + escapeAttr(region.id) + '" aria-pressed="' +
                String(state.searchRegion === region.id) + '">' +
                escapeHTML(region.name) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
        '<div class="search-summary"><span id="searchSummary">精选推荐</span>' +
          '<button class="text-link" type="button" data-search-reset>重置筛选</button></div>' +
        '<div class="search-results" id="searchResults" aria-live="polite"></div>' +
        '<div class="search-tips">' +
          '<p class="eyebrow">TRY SEARCHING</p>' +
          '<div class="search-suggestions">' +
            ['醒狮', '广绣', '香事', '鱼灯', '团扇'].map(function (word) {
              return '<button type="button" data-search-suggest="' + escapeAttr(word) + '">' +
                escapeHTML(word) + '</button>';
            }).join('') +
          '</div>' +
        '</div>' +
      '</div>';
    renderSearchResults();
    const input = document.getElementById('globalSearchInput');
    if (input) {
      const onInput = function () {
        state.searchQuery = input.value;
        renderSearchResults();
      };
      input.addEventListener('input', onInput);
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          input.blur();
        }
      });
      window.setTimeout(function () {
        if (state.route === 'search' && document.activeElement !== input) {
          input.focus({ preventScroll: true });
        }
      }, 90);
    }
  }

  function openSearchPage(type, query) {
    const nextType = SEARCH_TYPES.some(function (item) { return item.id === type; })
      ? type
      : 'all';
    if (state.route === 'search') {
      state.searchReturnRoute = state.searchReturnRoute || 'home';
    } else {
      state.searchReturnRoute = ['home', 'community', 'mall', 'profile'].indexOf(state.route) >= 0
        ? state.route
        : 'home';
    }
    state.searchType = nextType;
    state.searchQuery = safeString(query);
    state.searchRegion = 'all';
    if (state.route === 'search') {
      renderSearchPage();
    } else {
      navigate('search');
    }
  }

  /* ------------------------------------------------------------------------
     8.1 登录 / 注册
     ------------------------------------------------------------------------ */
  function renderLoginPage() {
    if (!els.loginContent) {
      return;
    }
    const user = getCurrentUser();
    if (user) {
      els.loginContent.innerHTML =
        '<div class="auth-page">' +
          '<section class="auth-hero auth-hero--signed">' +
            '<div class="auth-hero-photo" aria-hidden="true">' +
              '<img src="' + escapeAttr(embeddedAssetUrl('assets/images/opera-stage.webp')) + '" alt="">' +
            '</div>' +
            '<div class="auth-hero-copy">' +
              '<p class="eyebrow eyebrow--light">CURRENT SESSION</p>' +
              '<h2>你已登录为<br><em>' + escapeHTML(user.nickname) + '</em></h2>' +
              '<p>' + (isPublicDemo()
              ? '匿名演示会话 · 不收集手机号'
              : escapeHTML(providerLabel(user.provider)) + ' · ' + escapeHTML(accountPhoneLabel(user))) + '</p>' +
            '</div>' +
          '</section>' +
          '<section class="auth-card">' +
            '<div class="auth-signed-top">' +
              '<span class="profile-avatar" aria-hidden="true">' + escapeHTML(user.avatar) + '</span>' +
              '<div><strong>' + escapeHTML(user.nickname) + '</strong>' +
              '<span>' + (user.isCreator ? '认证创作者' : '普通会员') + '</span></div>' +
            '</div>' +
            '<button class="btn-primary" type="button" data-route="profile">进入我的</button>' +
            '<button class="btn-secondary auth-switch-button" type="button" data-switch-account>切换账号</button>' +
            (API_MODE
              ? '<p class="auth-demo-note">当前为服务端会话；切换账号会注销本机会话。</p>'
              : '<p class="auth-demo-note">演示登录不会连接真实微信或短信服务商。</p>') +
          '</section>' +
        '</div>';
      return;
    }

    if (isPublicDemo()) {
      els.loginContent.innerHTML = publicDemoLoginPageHTML();
      return;
    }

    els.loginContent.innerHTML =
      '<div class="auth-page">' +
        '<section class="auth-hero">' +
          '<div class="auth-hero-photo" aria-hidden="true">' +
            '<img src="' + escapeAttr(embeddedAssetUrl('assets/images/opera-stage.webp')) + '" alt="">' +
          '</div>' +
          '<div class="auth-hero-copy">' +
            '<p class="eyebrow eyebrow--light">ONE IDENTITY · MANY CRAFTS</p>' +
            '<h2>把手艺，<br><em>带回自己的行囊</em></h2>' +
            '<p>点赞、发布、申请创作者认证。一个账号，陪你走完湾区手作地图。</p>' +
          '</div>' +
          '<div class="auth-hero-tags">' +
            '<span>本地演示</span><span>不采集实名</span><span>数据留在本机</span>' +
          '</div>' +
        '</section>' +
        '<div class="wechat-env-note">' + icon(isWechatBrowser() ? 'wechat' : 'share') +
          '<span>' + (isWechatBrowser()
            ? '已检测到微信环境。正式上线时，这里会直接唤起公众号网页授权；当前先使用演示通道。'
            : '当前为浏览器环境。真实产品会在微信内走公众号授权，微信外使用手机号验证码兜底。') +
          '</span>' +
        '</div>' +
        '<section class="auth-card" aria-labelledby="loginTitle">' +
          '<div class="auth-card-head">' +
            '<p class="eyebrow">WELCOME TO THE BAY</p>' +
            '<h2 id="loginTitle">登录 / 注册</h2>' +
            '<p>一秒钟开始，不需要密码。</p>' +
          '</div>' +
          '<button class="auth-channel auth-channel--wechat" type="button" data-auth-wechat>' +
            '<span class="auth-channel-icon">' + icon('wechat') + '</span>' +
            '<span><strong>微信授权登录</strong><small>演示通道 · 一键体验</small></span>' +
            icon('arrow-right') +
          '</button>' +
          '<div class="auth-divider"><span>或使用手机号</span></div>' +
          '<form id="loginPhoneForm" novalidate>' +
            '<div class="form-field">' +
              '<label class="field-label" for="loginPhone">手机号</label>' +
              '<div class="phone-input-wrap">' +
                '<span>+86</span>' +
                '<input class="text-input" id="loginPhone" name="loginPhone" type="tel" ' +
                  'inputmode="numeric" autocomplete="tel" maxlength="11" placeholder="请输入 11 位手机号">' +
              '</div>' +
            '</div>' +
            '<div class="form-field">' +
              '<label class="field-label" for="loginCode">验证码</label>' +
              '<div class="otp-input-row">' +
                '<input class="text-input" id="loginCode" name="loginCode" type="text" ' +
                  'inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6 位验证码">' +
                '<button class="otp-button" id="sendCodeBtn" type="button" data-send-code>获取验证码</button>' +
              '</div>' +
            '</div>' +
            (API_MODE
            ? '<p class="auth-demo-code">验证码由服务端下发；开发环境会在提示中显示 <strong>devCode</strong>。</p>'
            : '<p class="auth-demo-code">演示验证码 <strong>' + escapeHTML(DEMO_OTP) + '</strong> · 仅本地校验，不发送短信</p>') +
            '<button class="btn-primary auth-submit" type="submit">登录 / 注册</button>' +
          '</form>' +
          '<button class="auth-demo-link" type="button" data-demo-login>' +
            icon('sparkles') + '使用创作者演示账号进入' +
          '</button>' +
          (API_MODE
            ? '<p class="auth-agreement">登录代表你同意 <a href="./legal/terms.html" target="_blank" rel="noopener">用户协议</a> 和 <a href="./legal/privacy.html" target="_blank" rel="noopener">隐私政策</a>。</p>'
            : '<p class="auth-agreement">登录代表你同意《社区公约》和《创作者规范》（演示版）。本页面不收集真实实名信息。</p>') +
        '</section>' +
        '<div class="auth-security">' +
          icon('lock') +
          (API_MODE
            ? '<p>登录状态由服务端会话（HttpOnly Cookie）维护，浏览器拿不到可伪造的角色或审核权。</p>'
            : '<p>演示认证：登录状态保存在本机 localStorage。真实环境应接入微信 OAuth / 手机号验证码与安全会话。</p>') +
        '</div>' +
        legalLinksHTML() +
      '</div>';

    const otpButton = document.getElementById('sendCodeBtn');
    if (otpButton && state.otpUntil > Date.now()) {
      startOtpCountdown();
    }
  }

  function handleSendCode() {
    const phoneInput = document.getElementById('loginPhone');
    const phone = normalizePhone(phoneInput ? phoneInput.value : '');
    if (!PHONE_PATTERN.test(phone)) {
      showToast('请输入有效的中国大陆手机号。', { warm: true });
      if (phoneInput) {
        phoneInput.focus();
      }
      return;
    }
    if (API_MODE) {
      apiSendLoginCode(phone);
      return;
    }
    state.otpPhone = phone;
    state.otpUntil = Date.now() + OTP_COOLDOWN * 1000;
    startOtpCountdown();
    showToast('演示验证码已生成：' + DEMO_OTP + '（不会发送短信）', { duration: 4200 });
  }

  function handleLoginSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget instanceof HTMLFormElement
      ? event.currentTarget
      : event.target;
    if (!form || !(form instanceof HTMLFormElement)) {
      return;
    }
    const phoneInput = form.querySelector('#loginPhone');
    const codeInput = form.querySelector('#loginCode');
    const phone = normalizePhone(phoneInput ? phoneInput.value : '');
    const code = String(codeInput ? codeInput.value : '').trim();

    if (!PHONE_PATTERN.test(phone)) {
      showToast('请输入有效的中国大陆手机号。', { warm: true });
      if (phoneInput) {
        phoneInput.focus();
      }
      return;
    }
    if (API_MODE) {
      if (!/^\d{6}$/.test(code)) {
        showToast('请输入 6 位验证码。', { warm: true });
        if (codeInput) {
          codeInput.focus();
        }
        return;
      }
      apiSubmitLoginCode(phone, code);
      return;
    }
    if (code !== DEMO_OTP) {
      showToast('验证码不正确。演示验证码为 ' + DEMO_OTP + '。', { warm: true });
      if (codeInput) {
        codeInput.focus();
      }
      return;
    }
    const account = getOrCreatePhoneAccount(phone);
    if (!account) {
      showToast('账号创建失败，请稍后重试。', { warm: true });
      return;
    }
    finishLogin(account);
  }

  function handleWechatDemoLogin() {
    if (API_MODE) {
      apiDevLogin({ wechat: true }, '微信演示登录');
      return;
    }
    const account = getOrCreateWechatDemoAccount();
    if (account) {
      finishLogin(account);
    }
  }

  function handleCreatorDemoLogin() {
    if (API_MODE) {
      // 契约 §1.3：GBA_DEMO_CREATOR_PHONE（默认 13800000001）首次登录自动获得 creator 角色。
      apiDevLogin({ phone: '13800000001' }, '创作者演示登录');
      return;
    }
    const account = state.accounts.find(function (item) {
      return item.id === 'acct-demo-creator';
    });
    if (!account) {
      showToast('演示创作者账号未载入。', { warm: true });
      return;
    }
    state.loginReturnRoute = 'creator';
    state.authIntent = { type: 'creator' };
    finishLogin(account);
  }

  /* ------------------------------------------------------------------------
     8.2 创作者中心
     ------------------------------------------------------------------------ */
  function creatorApplicationFormHTML(application) {
    const app = application || {};
    const selectedRegion = app.regionId || (getSelectedRegion() ? getSelectedRegion().id : '');
    const selectedCategory = app.categoryId || creatorCategories[0] && creatorCategories[0].id || '';
    const previewImage = safeImageUrl(state.portfolioImage);
    const previewMarkup = previewImage
      ? '<img src="' + escapeAttr(previewImage) + '" alt="代表作预览">'
      : EMPTY_IMAGE_PLACEHOLDER;
    return (
      '<section class="creator-apply-card" aria-labelledby="creatorApplyTitle">' +
        '<div class="creator-apply-heading">' +
          '<div>' +
            '<p class="eyebrow">CREATOR APPLICATION</p>' +
            '<h2 id="creatorApplyTitle">申请认证创作者</h2>' +
            '<p>认证通过后，你将拥有独立作品上传通道，作品仍需经过内容审核。</p>' +
          '</div>' +
          '<span class="small-badge">AI 初筛 + 人工复核</span>' +
        '</div>' +
        '<form id="creatorApplicationForm" novalidate>' +
          '<div class="form-field">' +
            '<label class="field-label" for="creatorName">创作者名称 <span class="optional">必填</span></label>' +
            '<input class="text-input" id="creatorName" name="creatorName" type="text" maxlength="30" ' +
              'autocomplete="nickname" placeholder="你的公开创作者名称" value="' +
              escapeAttr(app.creatorName || (getCurrentUser() ? getCurrentUser().nickname : '')) + '">' +
          '</div>' +
          '<div class="form-grid">' +
            '<div class="form-field">' +
              '<label class="field-label" for="creatorRegion">常驻地区</label>' +
              '<div class="select-wrap"><select class="select-input" id="creatorRegion" name="creatorRegion">' +
                '<option value="" disabled>请选择</option>' + regionOptionsHTML(selectedRegion) +
              '</select></div>' +
            '</div>' +
            '<div class="form-field">' +
              '<label class="field-label" for="creatorCategory">创作方向</label>' +
              '<div class="select-wrap"><select class="select-input" id="creatorCategory" name="creatorCategory">' +
                '<option value="" disabled>请选择</option>' + categoryOptionsHTML(selectedCategory) +
              '</select></div>' +
            '</div>' +
          '</div>' +
          '<div class="form-field">' +
            '<div class="field-label"><label for="creatorBio">个人简介</label>' +
              '<span class="char-count" id="creatorBioCount">' + (app.bio || '').length + ' / 300</span></div>' +
            '<textarea class="text-area" id="creatorBio" name="creatorBio" maxlength="300" ' +
              'placeholder="你的学习经历、擅长方向，以及为什么想成为创作者…">' + escapeHTML(app.bio || '') + '</textarea>' +
          '</div>' +
          '<div class="form-field">' +
            '<div class="field-label"><label for="creatorPlan">创作计划</label>' +
              '<span class="char-count" id="creatorPlanCount">' + (app.plan || '').length + ' / 300</span></div>' +
            '<textarea class="text-area" id="creatorPlan" name="creatorPlan" maxlength="300" ' +
              'placeholder="接下来计划做什么系列？会如何记录或分享？">' + escapeHTML(app.plan || '') + '</textarea>' +
          '</div>' +
          '<div class="form-field">' +
            '<div class="field-label">代表作图片 <span class="optional">建议上传 · 仅本地预览</span></div>' +
            (isPublicDemo()
              ? publicDemoUploadNoticeHTML()
              : '<input class="file-input" id="portfolioImageInput" type="file" accept="image/*" tabindex="-1" aria-label="选择代表作图片">' +
                '<button class="upload-box" type="button" data-file-trigger="portfolioImageInput">' +
                  '<span class="upload-preview" id="portfolioImagePreview" aria-hidden="true">' + previewMarkup + '</span>' +
                  '<span class="upload-copy">' +
                    '<strong id="portfolioImageTitle">' + (previewImage ? '已选择本地图片' : '选择一张代表作图片') + '</strong>' +
                    '<small id="portfolioImageName">' + (previewImage ? '仅本地预览 · 可作为审核参考' : 'JPG / PNG / WebP · 仅预览，不上传') + '</small>' +
                  '</span>' +
                  '<span class="upload-icon" aria-hidden="true">' + icon('image') + '</span>' +
                '</button>' +
                '<button class="image-remove" id="portfolioImageRemove" type="button"' + (previewImage ? '' : ' hidden') + '>移除图片</button>') +
          '</div>' +
          '<label class="checkbox-row" for="creatorAgreement">' +
            '<input id="creatorAgreement" name="creatorAgreement" type="checkbox">' +
            '<span>我确认作品为本人原创，并接受 AI 初筛与人工复核；虚假或侵权内容会被驳回。</span>' +
          '</label>' +
          '<p class="form-helper">' + icon('shield') +
            '<span>' + (isPublicDemo()
              ? '公网演示版：申请仅自己可见，无人审核；不开放图片上传。'
              : '演示环境不校验真实身份。真实上线需接入实名认证、版权声明与服务端审核。') + '</span>' +
          '</p>' +
          '<button class="btn-primary" type="submit">' + icon('upload') + '提交认证申请</button>' +
        '</form>' +
      '</section>'
    );
  }

  function creatorApplicationStatusHTML(application) {
    const isPending = application.status === 'pending';
    const ai = aiReviewLabel(application);
    const status = statusMeta(application.status);
    const portfolio = safeImageUrl(application.portfolioImage);
    const note = application.reviewNote;
    return (
      '<section class="application-status-card application-status-card--' + status.className + '" aria-labelledby="applicationStatusTitle">' +
        '<div class="application-status-top">' +
          '<div>' +
            '<p class="eyebrow">CREATOR REVIEW</p>' +
            '<h2 id="applicationStatusTitle">' +
              (isPending ? '认证申请审核中' : '认证申请未通过') +
            '</h2>' +
          '</div>' +
          '<span class="status-pill status-pill--' + status.className + '">' + status.label + '</span>' +
        '</div>' +
        '<p class="application-status-copy">' +
          (isPending
            ? '你的创作资料已经提交。通过人工复核后，创作者中心会开放作品上传通道。'
            : '你可以根据审核反馈补充资料，然后重新提交申请。') +
        '</p>' +
        (isPending
          ? '<span class="ai-review-label ' + ai.className + '"><i aria-hidden="true"></i>' + ai.text + '</span>'
          : '') +
        (note
          ? '<div class="application-review-note"><strong>审核反馈</strong><p>' + escapeHTML(note) + '</p></div>'
          : '') +
        '<div class="application-summary">' +
          '<div><span>创作方向</span><strong>' + escapeHTML(application.categoryName || '未填写') + '</strong></div>' +
          '<div><span>常驻地区</span><strong>' + escapeHTML(application.region || '未填写') + '</strong></div>' +
          '<div><span>提交时间</span><strong>' + escapeHTML(formatDateLabel(application.submittedAt) || '—') + '</strong></div>' +
        '</div>' +
        (portfolio
          ? '<div class="application-portfolio"><img src="' + escapeAttr(portfolio) + '" alt="申请代表作"><span>代表作</span></div>'
          : '') +
      '</section>'
    );
  }

  function creatorDashboardHTML(user, application) {
    const works = getCurrentUserWorks();
    const pending = works.filter(function (work) { return work.status === 'pending'; }).length;
    const approved = works.filter(function (work) { return work.status === 'approved'; }).length;
    const worksMarkup = works.length
      ? works.map(workItemHTML).join('')
      : emptyStateHTML('✦', '还没有作品', '把你的第一次手作练习传上来，让审核通过后的作品被更多人看到。');
    const categoryName = application && application.categoryName ? application.categoryName : '非遗创作';

    return (
      '<section class="creator-hero creator-hero--studio">' +
        '<div class="creator-hero-photo" aria-hidden="true"><img src="' +
          escapeAttr(embeddedAssetUrl('assets/images/incense-burner.webp')) + '" alt=""></div>' +
        '<div class="creator-hero-copy">' +
          '<span class="creator-hero-badge">' + icon('verified') + '认证创作者</span>' +
          '<h2>欢迎回来，<br><em>' + escapeHTML(user.nickname) + '</em></h2>' +
          '<p>' + escapeHTML(user.bio || '把喜欢的手艺，做成自己的作品。') + '</p>' +
          '<div class="creator-hero-meta"><span>' + escapeHTML(categoryName) + '</span>' +
            '<span>' + escapeHTML(user.regionId ? (getRegion(user.regionId) || {}).name || '湾区' : '湾区') + '</span></div>' +
        '</div>' +
        '<div class="creator-hero-orbit" aria-hidden="true"></div>' +
      '</section>' +
      '<section class="creator-stats" aria-label="创作者数据">' +
        '<div class="creator-stat"><strong>' + works.length + '</strong><span>全部作品</span></div>' +
        '<div class="creator-stat"><strong>' + pending + '</strong><span>待审核</span></div>' +
        '<div class="creator-stat"><strong>' + approved + '</strong><span>已通过</span></div>' +
      '</section>' +
      '<div class="creator-actions">' +
        '<button class="btn-primary" type="button" data-open-work-upload>' + icon('upload') + '上传新作品</button>' +
        '<button class="btn-secondary" type="button" data-route="community">去社区看看</button>' +
      '</div>' +
      '<section class="creator-works-block" data-works-section aria-labelledby="creatorWorksTitle">' +
        '<div class="block-heading">' +
          '<h3 id="creatorWorksTitle">' + icon('sparkles') + '我的作品</h3>' +
          '<span class="block-count">' + works.length + ' 件</span>' +
        '</div>' +
        '<div class="work-list">' + worksMarkup + '</div>' +
      '</section>' +
      '<div class="creator-guideline">' + icon('shield') +
        '<p>作品提交后会进入 AI 初筛 + 人工复核。通过后才会公开；每个审核结果都会保留在作品状态中。</p>' +
      '</div>' +
      '<div class="source-footer-link"><button type="button" class="footer-link" data-open-sources>' +
        icon('shield', 'icon--small') + '资料与图片来源</button></div>'
    );
  }

  function renderCreatorCenter() {
    if (!els.creatorContent) {
      return;
    }
    const user = getCurrentUser();
    if (!user) {
      els.creatorContent.innerHTML =
        '<section class="creator-gate">' +
          '<span class="creator-gate-icon">' + icon('lock') + '</span>' +
          '<h2>登录后进入创作者通道</h2>' +
          '<p>申请认证、上传作品和查看审核反馈都需要登录。</p>' +
          '<button class="btn-primary" type="button" data-login-open>去登录</button>' +
        '</section>';
      return;
    }

    const application = getApplicationForUser(user.id);
    if (user.isCreator) {
      els.creatorContent.innerHTML = creatorDashboardHTML(user, application);
      return;
    }

    let content = '';
    content +=
      '<section class="creator-hero creator-hero--apply">' +
        '<div class="creator-hero-photo" aria-hidden="true"><img src="' +
          escapeAttr(embeddedAssetUrl('assets/images/embroidery-hands.webp')) + '" alt=""></div>' +
        '<div class="creator-hero-copy">' +
          '<span class="creator-hero-badge">CREATOR CHANNEL</span>' +
          '<h2>从手作爱好者，<br><em>到认证创作者</em></h2>' +
          '<p>一个独立的创作通道：认证后上传作品，通过审核后被社区看见。</p>' +
        '</div>' +
        '<div class="creator-hero-orbit" aria-hidden="true"></div>' +
      '</section>' +
      '<div class="creator-process">' +
        '<div class="creator-step"><span>01</span><strong>提交资料</strong><small>方向 · 简介 · 计划 · 代表作</small></div>' +
        '<i aria-hidden="true"></i>' +
        '<div class="creator-step"><span>02</span><strong>AI + 人工</strong><small>初筛敏感词，人工确认</small></div>' +
        '<i aria-hidden="true"></i>' +
        '<div class="creator-step"><span>03</span><strong>开通通道</strong><small>上传作品，逐件审核</small></div>' +
      '</div>';

    if (!isVerifiedUser(user)) {
      content +=
        '<section class="creator-verify-gate">' +
          '<span class="creator-verify-icon">' + icon('shield') + '</span>' +
          '<div><h3>先完成实名认证</h3><p>创作者认证需要核对身份。演示环境即时通过，不会上传真实证件。</p></div>' +
          '<button class="btn-primary" type="button" data-open-verification>去实名认证</button>' +
        '</section>' +
        '<div class="source-footer-link"><button type="button" class="footer-link" data-open-sources>' +
        icon('shield', 'icon--small') + '资料与图片来源</button></div>';
      els.creatorContent.innerHTML = content;
      return;
    }

    if (application && application.status === 'pending') {
      content += creatorApplicationStatusHTML(application);
    } else {
      if (application && application.status === 'rejected') {
        content += creatorApplicationStatusHTML(application);
      }
      content += creatorApplicationFormHTML(application && application.status === 'rejected' ? application : null);
    }
    content += '<div class="source-footer-link"><button type="button" class="footer-link" data-open-sources>' +
      icon('shield', 'icon--small') + '资料与图片来源</button></div>';
    els.creatorContent.innerHTML = content;

    const portfolioInput = els.creatorContent.querySelector('#portfolioImageInput');
    if (portfolioInput) {
      portfolioInput.addEventListener('change', function () {
        const file = portfolioInput.files && portfolioInput.files[0];
        if (file) {
          handleImageSelection('portfolio', file);
        }
      });
    }
    const portfolioRemove = els.creatorContent.querySelector('#portfolioImageRemove');
    if (portfolioRemove) {
      portfolioRemove.addEventListener('click', function () {
        removeImage('portfolio');
      });
    }
    const bio = els.creatorContent.querySelector('#creatorBio');
    if (bio) {
      bio.addEventListener('input', function () {
        updateCharCount(bio, document.getElementById('creatorBioCount'), 300);
      });
    }
    const plan = els.creatorContent.querySelector('#creatorPlan');
    if (plan) {
      plan.addEventListener('input', function () {
        updateCharCount(plan, document.getElementById('creatorPlanCount'), 300);
      });
    }
  }

  function uploadFormHTML() {
    const user = getCurrentUser();
    const defaultRegion = user && user.regionId
      ? user.regionId
      : (getSelectedRegion() ? getSelectedRegion().id : (regions[0] ? regions[0].id : ''));
    return (
      '<form class="upload-sheet-form" id="uploadWorkForm" novalidate>' +
        '<div class="form-field">' +
          '<label class="field-label" for="workName">作品名称 <span class="optional">必填</span></label>' +
          '<input class="text-input" id="workName" name="workName" type="text" maxlength="40" ' +
            'autocomplete="off" placeholder="例如：给爷爷做的一盏鱼灯">' +
        '</div>' +
        '<div class="form-field">' +
          '<label class="field-label" for="workRegion">所属地区 <span class="optional">必填</span></label>' +
          '<div class="select-wrap">' +
            '<select class="select-input" id="workRegion" name="workRegion">' +
              '<option value="" disabled>请选择城市</option>' + regionOptionsHTML(defaultRegion) +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="form-field">' +
          '<div class="field-label"><label for="workIntro">作品简介</label>' +
            '<span class="char-count" id="workIntroCount">0 / 200</span></div>' +
          '<textarea class="text-area" id="workIntro" name="workIntro" maxlength="200" ' +
            'placeholder="讲讲它是怎么做出来的，或者你最想保留的那个瞬间…"></textarea>' +
        '</div>' +
        '<div class="form-field">' +
          '<div class="field-label">作品封面 <span class="optional">可选 · 仅在本地预览</span></div>' +
          (isPublicDemo()
            ? publicDemoUploadNoticeHTML()
            : '<input class="file-input" id="workImageInput" type="file" accept="image/*" tabindex="-1" aria-label="选择作品封面">' +
              '<button class="upload-box" type="button" data-file-trigger="workImageInput">' +
                '<span class="upload-preview" id="workImagePreview" aria-hidden="true">' + EMPTY_IMAGE_PLACEHOLDER + '</span>' +
                '<span class="upload-copy">' +
                  '<strong id="workImageTitle">选择一张本地图片</strong>' +
                  '<small id="workImageName">JPG / PNG / WebP · 仅预览，不上传</small>' +
                '</span>' +
                '<span class="upload-icon" aria-hidden="true">' + icon('image') + '</span>' +
              '</button>' +
              '<button class="image-remove" id="workImageRemove" type="button" hidden>移除图片</button>') +
        '</div>' +
        '<p class="form-helper">' + icon('shield') +
          '<span>' + (isPublicDemo()
            ? '公网演示版：作品仅自己可见，无人审核，不会公开展示。'
            : '提交后会进行本地 AI 关键词初筛并进入人工复核。通过前只对你可见，不会公开展示。') + '</span>' +
        '</p>' +
        '<button class="btn-primary" type="submit">' + icon('upload') + '提交作品并送审</button>' +
      '</form>'
    );
  }

  function openWorkUploadSheet() {
    const user = getCurrentUser();
    if (!user) {
      openLoginForIntent('creator', { type: 'workUpload' });
      return;
    }
    if (!user.isCreator) {
      showToast('请先完成创作者认证。', { warm: true });
      return;
    }
    state.creatorImage = '';
    state.imageTokens.work += 1;
    openSheet({
      eyebrow: 'CREATOR UPLOAD',
      title: '上传新作品',
      body: uploadFormHTML()
    });
    const form = document.getElementById('uploadWorkForm');
    if (form) {
      const intro = form.querySelector('#workIntro');
      if (intro) {
        intro.addEventListener('input', function () {
          updateCharCount(intro, document.getElementById('workIntroCount'), 200);
        });
      }
      const fileInput = form.querySelector('#workImageInput');
      if (fileInput) {
        fileInput.addEventListener('change', function () {
          const file = fileInput.files && fileInput.files[0];
          if (file) {
            handleImageSelection('work', file);
          }
        });
      }
      const removeButton = form.querySelector('#workImageRemove');
      if (removeButton) {
        removeButton.addEventListener('click', function () {
          removeImage('work');
        });
      }
    }
  }

  function updateCharCount(input, target, maxLength) {
    if (!input || !target) {
      return;
    }
    const count = Math.min(input.value.length, maxLength);
    target.textContent = count + ' / ' + maxLength;
  }

  function handleVersionClick() {
    if (isPublicDemo()) {
      return;
    }
    window.clearTimeout(state.versionResetTimer);
    state.versionClicks += 1;

    if (state.versionClicks >= 5) {
      state.versionClicks = 0;
      if (API_MODE && !hasApiRole('moderator') && !hasApiRole('admin')) {
        showToast('当前账号没有审核权限，服务端会拒绝审核操作。', { warm: true });
        navigate('profile');
        return;
      }
      state.auditUnlocked = true;
      clearToast();
      navigate('audit');
      return;
    }

    if (state.versionClicks === 3) {
      showToast('继续轻点版本号 2 次…', { duration: 1600 });
    }

    state.versionResetTimer = window.setTimeout(function () {
      state.versionClicks = 0;
    }, 1800);
  }

  /* ------------------------------------------------------------------------
     9. Upload / AI screening
     ------------------------------------------------------------------------ */
  function screenContent(text) {
    const normalized = String(text || '').toLowerCase();
    return sensitiveWords.filter(function (word) {
      return typeof word === 'string' && word && normalized.indexOf(word.toLowerCase()) >= 0;
    });
  }

  function handleWorkSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget instanceof HTMLFormElement
      ? event.currentTarget
      : event.target;
    if (!form || !(form instanceof HTMLFormElement)) {
      return;
    }
    const user = getCurrentUser();
    if (!user) {
      closeSheet({ restoreFocus: false });
      openLoginForIntent('creator', { type: 'workUpload' });
      showToast('登录后才能上传作品。', { warm: true });
      return;
    }
    if (!user.isCreator) {
      showToast('当前账号尚未通过创作者认证。', { warm: true });
      return;
    }

    const nameInput = form.querySelector('#workName');
    const regionSelect = form.querySelector('#workRegion');
    const introInput = form.querySelector('#workIntro');
    const name = nameInput ? nameInput.value.trim() : '';
    const regionId = regionSelect ? regionSelect.value : '';
    const intro = introInput ? introInput.value.trim() : '';

    if (name.length < 2) {
      showToast('请先填写至少 2 个字的作品名称。', { warm: true });
      if (nameInput) {
        nameInput.focus();
      }
      return;
    }
    if (!getRegion(regionId)) {
      showToast('请选择作品所属的湾区城市。', { warm: true });
      if (regionSelect) {
        regionSelect.focus();
      }
      return;
    }
    if (intro.length < 5) {
      showToast('请用至少 5 个字介绍一下这件作品。', { warm: true });
      if (introInput) {
        introInput.focus();
      }
      return;
    }

    if (API_MODE) {
      apiSubmitWork(name, regionId, intro);
      return;
    }

    const region = getRegion(regionId);
    const sourceProject = region && Array.isArray(region.projects) ? region.projects[0] : null;
    const hits = screenContent(name + '\n' + intro);
    const work = normalizeWork({
      id: uniqueId('user-work'),
      authorId: user.id,
      authorName: user.nickname,
      name: name,
      regionId: region.id,
      region: region.name,
      intro: intro,
      emoji: sourceProject ? sourceProject.emoji : '🧶',
      tone: sourceProject ? sourceProject.tone : 'jade',
      status: 'pending',
      aiStatus: hits.length ? 'flagged' : 'passed',
      aiHits: hits,
      createdAt: Date.now(),
      image: state.creatorImage,
      reviewNote: ''
    });

    if (!work) {
      showToast('作品信息不完整，请检查后再试。', { warm: true });
      return;
    }

    state.works.unshift(work);
    state.creatorImage = '';
    state.imageTokens.work += 1;
    const saved = writeJSON(STORAGE.works, state.works);
    closeSheet({ restoreFocus: false });
    if (state.route === 'creator') {
      renderCreatorCenter();
    }
    renderAuditIfVisible();

    if (hits.length) {
      showToast('作品已提交：AI 初筛命中 ' + hits.length + ' 个待复核词，等待人工复核。', { warm: true });
    } else {
      showToast('作品已提交：AI 初筛通过，等待人工确认。');
    }

    if (!saved) {
      window.setTimeout(function () {
        showToast('作品已加入本页，但本地存储写入失败，刷新后可能不会保留。', { warm: true, duration: 3200 });
      }, 2800);
    }

    window.setTimeout(function () {
      const worksSection = els.creatorContent.querySelector('[data-works-section]');
      if (worksSection) {
        scrollMainToElement(worksSection, 10);
      }
    }, 100);
  }

  function handleCreatorApplicationSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget instanceof HTMLFormElement
      ? event.currentTarget
      : event.target;
    if (!form || !(form instanceof HTMLFormElement)) {
      return;
    }
    const user = getCurrentUser();
    if (!user) {
      openLoginForIntent('creator', { type: 'creator' });
      return;
    }
    if (!isVerifiedUser(user)) {
      showToast('请先完成实名认证，再申请创作者。', { warm: true });
      openVerificationSheet();
      return;
    }

    const nameInput = form.querySelector('#creatorName');
    const regionSelect = form.querySelector('#creatorRegion');
    const categorySelect = form.querySelector('#creatorCategory');
    const bioInput = form.querySelector('#creatorBio');
    const planInput = form.querySelector('#creatorPlan');
    const agreement = form.querySelector('#creatorAgreement');
    const creatorName = nameInput ? nameInput.value.trim() : '';
    const regionId = regionSelect ? regionSelect.value : '';
    const categoryId = categorySelect ? categorySelect.value : '';
    const bio = bioInput ? bioInput.value.trim() : '';
    const plan = planInput ? planInput.value.trim() : '';
    const region = getRegion(regionId);
    const category = creatorCategories.find(function (item) {
      return item.id === categoryId;
    });

    if (creatorName.length < 2) {
      showToast('请填写至少 2 个字的创作者名称。', { warm: true });
      if (nameInput) {
        nameInput.focus();
      }
      return;
    }
    if (!region) {
      showToast('请选择常驻的湾区城市。', { warm: true });
      if (regionSelect) {
        regionSelect.focus();
      }
      return;
    }
    if (!category) {
      showToast('请选择创作方向。', { warm: true });
      if (categorySelect) {
        categorySelect.focus();
      }
      return;
    }
    if (bio.length < 20) {
      showToast('个人简介至少需要 20 个字，让审核者更了解你。', { warm: true });
      if (bioInput) {
        bioInput.focus();
      }
      return;
    }
    if (plan.length < 10) {
      showToast('请简单描述你的创作计划（至少 10 个字）。', { warm: true });
      if (planInput) {
        planInput.focus();
      }
      return;
    }
    if (!agreement || !agreement.checked) {
      showToast('请确认原创与审核规范。', { warm: true });
      if (agreement) {
        agreement.focus();
      }
      return;
    }

    if (API_MODE) {
      apiSubmitCreatorApplication({
        creatorName: creatorName,
        region: region,
        category: category,
        bio: bio,
        plan: plan
      });
      return;
    }

    const hits = screenContent(creatorName + '\n' + bio + '\n' + plan);
    const previous = getApplicationForUser(user.id, true);
    const application = normalizeCreatorApplication({
      id: previous ? previous.id : uniqueId('creator-app'),
      userId: user.id,
      creatorName: creatorName,
      regionId: region.id,
      region: region.name,
      categoryId: category.id,
      categoryName: category.name,
      bio: bio,
      plan: plan,
      portfolioImage: state.portfolioImage || '',
      status: 'pending',
      aiStatus: hits.length ? 'flagged' : 'passed',
      aiHits: hits,
      reviewNote: '',
      submittedAt: Date.now(),
      reviewedAt: null
    });

    if (!application) {
      showToast('申请信息不完整，请检查后再试。', { warm: true });
      return;
    }

    if (previous) {
      state.creatorApplications = state.creatorApplications.map(function (item) {
        return item.id === previous.id ? application : item;
      });
    } else {
      state.creatorApplications.unshift(application);
    }
    state.portfolioImage = '';
    state.imageTokens.portfolio += 1;
    const saved = writeJSON(STORAGE.creatorApplications, state.creatorApplications);
    renderCreatorCenter();
    renderAuditIfVisible();

    if (hits.length) {
      showToast('认证申请已提交：AI 初筛命中 ' + hits.length + ' 个待复核词，转人工复核。', { warm: true });
    } else {
      showToast('认证申请已提交：AI 初筛通过，等待人工确认。');
    }
    if (!saved) {
      window.setTimeout(function () {
        showToast('申请已加入本页，但本地存储写入失败。', { warm: true });
      }, 2800);
    }
    window.setTimeout(function () {
      const statusCard = document.querySelector('.application-status-card');
      if (statusCard) {
        scrollMainToElement(statusCard, 10);
      }
    }, 120);
  }

  function renderAuditIfVisible() {
    if (state.route === 'audit') {
      renderAudit();
    }
  }

  /* ------------------------------------------------------------------------
     10. Review panel
     ------------------------------------------------------------------------ */
  function getPendingReviewItems() {
    if (API_MODE) {
      // 契约 §5.7：审核队列来自 bootstrap.reviews / GET /admin/reviews（含目标快照）。
      const queue = state.apiQueue || {};
      return {
        works: Array.isArray(queue.works) ? queue.works : [],
        posts: Array.isArray(queue.posts) ? queue.posts : [],
        comments: Array.isArray(queue.comments) ? queue.comments : [],
        creators: Array.isArray(queue.creators) ? queue.creators : []
      };
    }
    return {
      works: state.works.filter(function (work) {
        return work.status === 'pending';
      }),
      posts: state.userPosts.filter(function (post) {
        return post.status === 'pending';
      }),
      comments: state.comments.filter(function (comment) {
        return comment.status === 'pending';
      }),
      creators: state.creatorApplications.filter(function (app) {
        return app.status === 'pending';
      })
    };
  }

  function auditAiMarkup(item) {
    const flagged = item.aiStatus === 'flagged';
    const hits = Array.isArray(item.aiHits) ? item.aiHits : [];
    return (
      '<div class="audit-ai-row">' +
        '<span class="audit-ai-tag' + (flagged ? ' is-flagged' : '') + '"><i aria-hidden="true"></i>' +
          (flagged ? 'AI 初筛待复核' : 'AI 初筛通过') + '</span>' +
        (item.region || item.regionName
          ? '<span class="audit-region">' + escapeHTML(item.region || item.regionName) + '</span>'
          : '') +
      '</div>' +
      (flagged
        ? '<div class="audit-hits"><span>命中预设词</span>' +
            (hits.length
              ? hits.map(function (word) {
                  return '<span>' + escapeHTML(word) + '</span>';
                }).join('')
              : '<span>待人工判断</span>') +
          '</div>'
        : '')
    );
  }

  function auditActionsMarkup(type, id) {
    return (
      '<div class="audit-actions">' +
        '<button class="audit-btn audit-btn--reject" type="button" ' +
          'data-audit-action="reject" data-audit-type="' + escapeAttr(type) + '" ' +
          'data-target-id="' + escapeAttr(id) + '">驳回</button>' +
        '<button class="audit-btn audit-btn--approve" type="button" ' +
          'data-audit-action="approve" data-audit-type="' + escapeAttr(type) + '" ' +
          'data-target-id="' + escapeAttr(id) + '">' + icon('check') + '通过</button>' +
      '</div>'
    );
  }

  function auditWorkCardHTML(work) {
    return (
      '<article class="audit-card" data-audit-card="' + escapeAttr(work.id) + '">' +
        '<div class="audit-card-top">' +
          '<div class="audit-media">' +
            artMarkup(work, { alt: work.name, label: work.region }) +
          '</div>' +
          '<div class="audit-card-info">' +
            auditAiMarkup(work) +
            '<h3>' + escapeHTML(work.name) + '</h3>' +
            '<p class="audit-date">' + escapeHTML(work.authorName || '本地创作者') + ' · ' +
              escapeHTML(formatDateLabel(work.createdAt) || '演示提交') + '</p>' +
          '</div>' +
        '</div>' +
        '<p class="audit-copy">' + escapeHTML(work.intro) + '</p>' +
        auditActionsMarkup('work', work.id) +
      '</article>'
    );
  }

  function auditPostCardHTML(post) {
    return (
      '<article class="audit-card audit-card--post" data-audit-card="' + escapeAttr(post.id) + '">' +
        '<div class="audit-card-top">' +
          '<div class="audit-media">' +
            artMarkup(post, {
              alt: post.nickname + '发布的内容',
              label: post.imageCaption || '社区动态'
            }) +
          '</div>' +
          '<div class="audit-card-info">' +
            auditAiMarkup(post) +
            '<h3>' + escapeHTML(post.nickname) + '</h3>' +
            '<p class="audit-date">' + escapeHTML(post.topic || '#社区动态') + ' · ' +
              escapeHTML(formatDateLabel(post.createdAt) || '刚刚') + '</p>' +
          '</div>' +
        '</div>' +
        '<p class="audit-copy">' + escapeHTML(post.content) + '</p>' +
        auditActionsMarkup('post', post.id) +
      '</article>'
    );
  }

  function auditCommentCardHTML(comment) {
    const post = getPost(comment.postId);
    const flagged = comment.aiStatus === 'flagged';
    const hits = Array.isArray(comment.aiHits) ? comment.aiHits : [];
    return (
      '<article class="audit-card audit-card--comment" data-audit-card="' + escapeAttr(comment.id) + '">' +
        '<div class="creator-audit-head">' +
          '<span class="post-avatar avatar--' + escapeAttr(avatarToneClass(comment.avatarTone)) + '" aria-hidden="true">' +
            escapeHTML(firstCharacter(comment.avatar || comment.nickname)) +
          '</span>' +
          '<div class="creator-audit-title">' +
            '<div class="audit-ai-row">' +
              '<span class="audit-ai-tag' + (flagged ? ' is-flagged' : '') + '"><i aria-hidden="true"></i>' +
                (flagged ? 'AI 初筛待复核' : 'AI 初筛通过') + '</span>' +
              '<span class="audit-region">评论</span>' +
            '</div>' +
            '<h3>' + escapeHTML(comment.nickname) + '</h3>' +
            '<p class="audit-date">' + escapeHTML(formatTimeAgo(comment.createdAt) || '刚刚') + '</p>' +
          '</div>' +
        '</div>' +
        (flagged
          ? '<div class="audit-hits"><span>命中预设词</span>' +
              (hits.length
                ? hits.map(function (word) {
                    return '<span>' + escapeHTML(word) + '</span>';
                  }).join('')
                : '<span>待人工判断</span>') +
            '</div>'
          : '') +
        '<div class="audit-comment-body">' +
          '<p class="audit-comment-text">' + nl2br(comment.content) + '</p>' +
          '<div class="audit-comment-context">' +
            icon('community') +
            '<span>' + (post
              ? '评论于「' + escapeHTML(post.nickname) + '」的动态：' + escapeHTML(truncate(post.content, 48))
              : '原帖已不存在') + '</span>' +
          '</div>' +
        '</div>' +
        auditActionsMarkup('comment', comment.id) +
      '</article>'
    );
  }

  function auditCreatorCardHTML(application) {
    const applicant = state.accounts.find(function (account) {
      return account.id === application.userId;
    });
    const portfolio = safeImageUrl(application.portfolioImage);
    return (
      '<article class="audit-card audit-card--creator" data-audit-card="' + escapeAttr(application.id) + '">' +
        '<div class="creator-audit-head">' +
          '<span class="post-avatar avatar--' + escapeAttr(applicant ? applicant.avatarTone : 'jade') + '" aria-hidden="true">' +
            escapeHTML(firstCharacter(application.creatorName)) +
          '</span>' +
          '<div class="creator-audit-title">' +
            '<div class="audit-ai-row">' +
              '<span class="audit-ai-tag' + (application.aiStatus === 'flagged' ? ' is-flagged' : '') +
                '"><i aria-hidden="true"></i>' +
                (application.aiStatus === 'flagged' ? 'AI 初筛待复核' : 'AI 初筛通过') + '</span>' +
              '<span class="audit-region">' + escapeHTML(application.region || '未填写') + '</span>' +
            '</div>' +
            '<h3>' + escapeHTML(application.creatorName) + '</h3>' +
            '<p class="audit-date">' + escapeHTML(application.categoryName || '非遗创作') + ' · ' +
              escapeHTML(formatDateLabel(application.submittedAt) || '刚刚提交') + '</p>' +
          '</div>' +
        '</div>' +
        '<div class="creator-audit-body">' +
          (portfolio
            ? '<div class="creator-audit-portfolio"><img src="' + escapeAttr(portfolio) + '" alt="申请代表作"></div>'
            : '') +
          '<div class="creator-audit-copy">' +
            '<strong>个人简介</strong><p>' + escapeHTML(application.bio) + '</p>' +
            '<strong>创作计划</strong><p>' + escapeHTML(application.plan) + '</p>' +
          '</div>' +
        '</div>' +
        (application.aiStatus === 'flagged'
          ? '<div class="audit-hits"><span>命中预设词</span>' +
              (application.aiHits.length
                ? application.aiHits.map(function (word) {
                    return '<span>' + escapeHTML(word) + '</span>';
                  }).join('')
                : '<span>待人工判断</span>') +
            '</div>'
          : '') +
        auditActionsMarkup('creator', application.id) +
      '</article>'
    );
  }

  function auditOrdersHTML() {
    if (API_MODE) {
      const stats = state.apiStats && typeof state.apiStats === 'object' ? state.apiStats : {};
      return (
        '<section class="audit-ops" aria-labelledby="auditOpsTitle">' +
          '<div class="audit-ops-head">' +
            '<div><span class="audit-badge"><i></i>运营看板</span><h2 id="auditOpsTitle">订单与售后</h2></div>' +
            '<span class="audit-role">当前角色 · ' + escapeHTML(roleLabel()) + '</span>' +
          '</div>' +
          '<div class="audit-metrics">' +
            '<div><strong>' + escapeHTML(String(stats.orders || 0)) + '</strong><span>全部订单</span></div>' +
            '<div><strong>' + escapeHTML(String(stats.pendingOrders || 0)) + '</strong><span>待处理订单</span></div>' +
            '<div><strong>' + escapeHTML(String(stats.pendingReviews || 0)) + '</strong><span>待审内容</span></div>' +
            '<div><strong>' + escapeHTML(String(stats.users || 0)) + '</strong><span>注册用户</span></div>' +
          '</div>' +
          '<div class="audit-empty audit-empty--compact"><strong>订单明细在服务端管理</strong>' +
            '<p>v4 契约未提供 GET /admin/orders 列表接口；发货 / 退款由服务端订单状态机校验执行，本页仅展示 bootstrap.stats 统计。</p></div>' +
          '<div class="role-matrix">' +
            '<span>访客：浏览 / 检索</span><span>会员：预约 / 下单 / 发帖</span>' +
            '<span>创作者：上传 / 管理作品</span><span>运营：审核 / 发货 / 退款</span>' +
          '</div>' +
        '</section>'
      );
    }
    const orders = state.orders.slice().sort(function (a, b) {
      return b.createdAt - a.createdAt;
    });
    const paidCount = orders.filter(function (order) { return order.status === 'paid'; }).length;
    const afterSaleCount = orders.filter(function (order) { return order.status === 'after_sale'; }).length;
    const gmv = orders.filter(function (order) {
      return ['paid', 'shipped', 'completed'].indexOf(order.status) >= 0;
    }).reduce(function (sum, order) { return sum + order.total; }, 0);
    return (
      '<section class="audit-ops" aria-labelledby="auditOpsTitle">' +
        '<div class="audit-ops-head">' +
          '<div><span class="audit-badge"><i></i>运营看板</span><h2 id="auditOpsTitle">订单与售后</h2></div>' +
          '<span class="audit-role">当前角色 · ' + escapeHTML(roleLabel()) + '</span>' +
        '</div>' +
        '<div class="audit-metrics">' +
          '<div><strong>' + orders.length + '</strong><span>全部订单</span></div>' +
          '<div><strong>' + paidCount + '</strong><span>待发货</span></div>' +
          '<div><strong>' + afterSaleCount + '</strong><span>售后中</span></div>' +
          '<div><strong>¥' + priceText(gmv) + '</strong><span>演示 GMV</span></div>' +
        '</div>' +
        (orders.length
          ? '<div class="audit-order-list">' + orders.slice(0, 6).map(function (order) {
              const meta = orderStatusMeta(order.status);
              return '<article class="audit-order">' +
                '<div><span class="order-number">' + escapeHTML(order.id) + '</span>' +
                  '<span class="order-status order-status--' + escapeAttr(meta.tone) + '">' +
                    escapeHTML(meta.label) + '</span></div>' +
                '<p>' + escapeHTML(order.items.map(function (item) { return item.name; }).join('、')) + '</p>' +
                '<small>¥' + priceText(order.total) + ' · ' + escapeHTML(addressSummary(order.address)) + '</small>' +
                '<div class="audit-order-actions">' +
                  (order.status === 'paid'
                    ? '<button type="button" data-audit-order-ship="' + escapeAttr(order.id) + '">标记发货</button>'
                    : '') +
                  (order.status === 'after_sale'
                    ? '<button type="button" data-audit-order-refund="' + escapeAttr(order.id) + '">同意退款</button>'
                    : '') +
                  '<button type="button" class="is-muted" data-order-detail="' + escapeAttr(order.id) + '">详情</button>' +
                '</div>' +
              '</article>';
            }).join('') + '</div>'
          : '<div class="audit-empty audit-empty--compact"><strong>还没有订单</strong><p>用户完成演示下单后会出现在这里。</p></div>') +
        '<div class="role-matrix">' +
          '<span>访客：浏览 / 检索</span><span>会员：预约 / 下单 / 发帖</span>' +
          '<span>创作者：上传 / 管理作品</span><span>运营：审核 / 发货 / 退款</span>' +
        '</div>' +
      '</section>'
    );
  }

  function renderAudit() {
    if (!els.auditContent) {
      return;
    }
    if (API_MODE && !hasApiRole('moderator') && !hasApiRole('admin')) {
      els.auditContent.innerHTML =
        '<section class="audit-hero" aria-labelledby="auditTitle">' +
          '<div class="audit-hero-top">' +
            '<span class="audit-badge"><i aria-hidden="true"></i>人工复核工作台</span>' +
            '<span class="audit-hero-count">AUTH REQUIRED</span>' +
          '</div>' +
          '<h2 id="auditTitle">没有审核权限</h2>' +
          '<p>审核台仅对 moderator / admin 开放；服务端会对审核接口返回 403，前端不展示任何队列内容。</p>' +
        '</section>';
      return;
    }
    if (REVIEW_TABS.every(function (tab) { return tab.id !== state.auditTab; })) {
      state.auditTab = 'works';
    }
    const pending = getPendingReviewItems();
    const total = pending.works.length + pending.posts.length +
      pending.comments.length + pending.creators.length;
    const countMap = {
      works: pending.works.length,
      posts: pending.posts.length,
      comments: pending.comments.length,
      creators: pending.creators.length
    };

    // API 模式：队列为空可能是页面加载后才产生的待审内容（旧 bootstrap 快照）。
    // 这里按 2.5s 节流自动补拉一次，避免管理员看到"空队列"而错过新任务。
    if (API_MODE && state.route === 'audit' && total === 0 && !state.auditFetching &&
        Date.now() - (Number(state.auditLastFetchAt) || 0) > 2500) {
      apiRefreshAuditQueue().then(function () {
        if (state.route === 'audit') {
          renderAudit();
        }
      });
    }

    if (state.route === 'audit') {
      els.headerSubtitle.textContent = total
        ? total + ' 项内容等待人工处理'
        : '所有内容已处理完毕';
    }

    const tabsMarkup = REVIEW_TABS.map(function (tab) {
      const active = state.auditTab === tab.id;
      return '<button class="review-tab' + (active ? ' is-active' : '') + '" type="button" ' +
        'data-audit-tab="' + tab.id + '" aria-pressed="' + String(active) + '">' +
        escapeHTML(tab.label) +
        '<span>' + countMap[tab.id] + '</span>' +
      '</button>';
    }).join('');

    let queueMarkup = '';
    if (state.auditTab === 'works') {
      queueMarkup = pending.works.length
        ? '<div class="audit-list" aria-live="polite">' + pending.works.map(auditWorkCardHTML).join('') + '</div>'
        : '<div class="audit-empty"><span class="empty-state-icon" aria-hidden="true">✓</span>' +
          '<strong>作品队列已清空</strong><p>创作者提交新作品后会出现在这里。</p></div>';
    } else if (state.auditTab === 'posts') {
      queueMarkup = pending.posts.length
        ? '<div class="audit-list" aria-live="polite">' + pending.posts.map(auditPostCardHTML).join('') + '</div>'
        : '<div class="audit-empty"><span class="empty-state-icon" aria-hidden="true">✓</span>' +
          '<strong>帖子队列已清空</strong><p>社区用户提交的待审核动态会出现在这里。</p></div>';
    } else if (state.auditTab === 'comments') {
      queueMarkup = pending.comments.length
        ? '<div class="audit-list" aria-live="polite">' + pending.comments.map(auditCommentCardHTML).join('') + '</div>'
        : '<div class="audit-empty"><span class="empty-state-icon" aria-hidden="true">✓</span>' +
          '<strong>评论队列已清空</strong><p>新评论会先进入这里，通过后才会公开。</p></div>';
    } else {
      queueMarkup = pending.creators.length
        ? '<div class="audit-list" aria-live="polite">' + pending.creators.map(auditCreatorCardHTML).join('') + '</div>'
        : '<div class="audit-empty"><span class="empty-state-icon" aria-hidden="true">✓</span>' +
          '<strong>认证队列已清空</strong><p>新的创作者申请会出现在这里。</p></div>';
    }

    els.auditContent.innerHTML =
      '<section class="audit-hero" aria-labelledby="auditTitle">' +
        '<div class="audit-hero-top">' +
          '<span class="audit-badge"><i aria-hidden="true"></i>人工复核工作台</span>' +
          '<span class="audit-hero-count">' + (API_MODE ? 'AI + HUMAN · LIVE' : 'AI + HUMAN · LOCAL') + '</span>' +
        '</div>' +
        '<h2 id="auditTitle">待处理内容 <span>' + total + '</span></h2>' +
        '<p>作品、社区帖子、评论与创作者认证分别复核。AI 初筛结果仅作线索，最终结论由你判断。</p>' +
      '</section>' +
      auditOrdersHTML() +
      (API_MODE ? auditReportsHTML() : '') +
      '<div class="review-tabs" role="tablist" aria-label="审核队列">' + tabsMarkup + '</div>' +
      queueMarkup +
      '<div class="audit-toolbar">' +
        (API_MODE
          ? '<p>审核权限由服务端角色校验<br>通过/驳回写入 audit_logs 审计日志</p>' +
            '<button class="reset-button" type="button" disabled aria-disabled="true" ' +
              'title="在线数据由服务端保存，不可重置">' + icon('refresh') + '在线数据不可重置</button>'
          : '<p>隐藏入口 · 仅用于本地演示<br>不构成真实内容审核或实名认证</p>' +
            '<button class="reset-button" type="button" data-reset-demo>' + icon('refresh') + '重置演示数据</button>') +
      '</div>';
  }

  function reviewAuditItem(type, id, action, reason) {
    if (API_MODE) {
      apiReviewDecision(type, id, action === 'approve', reason);
      return;
    }
    const approved = action === 'approve';
    let target = null;
    let saved = false;

    if (type === 'work') {
      target = state.works.find(function (work) {
        return work.id === id;
      });
      if (!target || target.status !== 'pending') {
        return;
      }
      target.status = approved ? 'approved' : 'rejected';
      target.reviewedAt = Date.now();
      target.reviewNote = approved
        ? '人工复核通过：作品信息完整，已进入公开展示队列。'
        : (reason || '人工复核未通过：请补充清晰的制作过程与作品说明后再次提交。');
      saved = writeJSON(STORAGE.works, state.works);
    } else if (type === 'post') {
      target = state.userPosts.find(function (post) {
        return post.id === id;
      });
      if (!target || target.status !== 'pending') {
        return;
      }
      target.status = approved ? 'approved' : 'rejected';
      target.reviewedAt = Date.now();
      target.reviewNote = approved
        ? '人工审核通过，内容已公开。'
        : (reason || '人工审核未通过，请补充作品信息后重新发布。');
      saved = writeJSON(STORAGE.posts, state.userPosts);
      if (getCurrentUser() && target.authorId === getCurrentUser().id) {
        // 当前审核员恰好也是作者时，刷新动态视图。
        if (state.route === 'community') {
          renderCommunityFeed();
        }
      }
    } else if (type === 'comment') {
      target = state.comments.find(function (comment) {
        return comment.id === id;
      });
      if (!target || target.status !== 'pending') {
        return;
      }
      target.status = approved ? 'approved' : 'rejected';
      target.reviewedAt = Date.now();
      target.reviewNote = approved
        ? '评论审核通过，已公开。'
        : (reason || '评论未通过审核：请避免广告、引流或与主题无关的内容。');
      saved = writeJSON(STORAGE.comments, state.comments);
      refreshCommentCounts(target.postId);
    } else if (type === 'creator') {
      target = state.creatorApplications.find(function (app) {
        return app.id === id;
      });
      if (!target || target.status !== 'pending') {
        return;
      }
      target.status = approved ? 'approved' : 'rejected';
      target.reviewedAt = Date.now();
      target.reviewNote = approved
        ? '认证通过：创作方向清晰，代表作与申请信息完整。'
        : (reason || '认证未通过：请补充与申请方向相关的作品和更具体的创作计划。');
      const account = state.accounts.find(function (item) {
        return item.id === target.userId;
      });
      if (account && approved) {
        account.isCreator = true;
        account.creatorSince = Date.now();
        if (target.creatorName) {
          account.nickname = target.creatorName;
          account.avatar = firstCharacter(target.creatorName);
        }
        if (target.bio) {
          account.bio = target.bio;
        }
        if (target.regionId) {
          account.regionId = target.regionId;
        }
        saveAccounts();
        let postsChanged = false;
        state.userPosts.forEach(function (post) {
          if (post.authorId === account.id) {
            post.nickname = account.nickname;
            post.avatar = account.avatar;
            post.isCreator = true;
            postsChanged = true;
          }
        });
        if (postsChanged) {
          writeJSON(STORAGE.posts, state.userPosts);
        }
        let worksChanged = false;
        state.works.forEach(function (work) {
          if (work.authorId === account.id) {
            work.authorName = account.nickname;
            worksChanged = true;
          }
        });
        if (worksChanged) {
          writeJSON(STORAGE.works, state.works);
        }
        let commentsChanged = false;
        state.comments.forEach(function (comment) {
          if (comment.authorId === account.id) {
            comment.nickname = account.nickname;
            comment.avatar = account.avatar;
            commentsChanged = true;
          }
        });
        if (commentsChanged) {
          writeJSON(STORAGE.comments, state.comments);
        }
      }
      saved = writeJSON(STORAGE.creatorApplications, state.creatorApplications);
    }

    if (!target) {
      return;
    }
    renderAudit();
    const label = type === 'creator'
      ? '创作者申请'
      : (type === 'post' ? '社区帖子' : (type === 'comment' ? '评论' : '作品'));
    showToast(
      approved ? '已通过该' + label + '，状态已保存。' : '已驳回该' + label + '，状态已更新。',
      { warm: !approved }
    );
    if (!saved) {
      window.setTimeout(function () {
        showToast('状态已在本页更新，但本地存储写入失败。', { warm: true });
      }, 2800);
    }
  }

  function openRejectReviewSheet(type, id) {
    let title = '这条内容';
    if (type === 'work') {
      const work = state.works.find(function (item) { return item.id === id; });
      title = work ? '作品「' + work.name + '」' : title;
    } else if (type === 'post') {
      const post = state.userPosts.find(function (item) { return item.id === id; });
      title = post ? post.nickname + '的社区动态' : title;
    } else if (type === 'comment') {
      const comment = state.comments.find(function (item) { return item.id === id; });
      title = comment ? comment.nickname + '的评论' : title;
    } else if (type === 'creator') {
      const app = state.creatorApplications.find(function (item) { return item.id === id; });
      title = app ? app.creatorName + '的创作者申请' : title;
    }
    state.reviewTarget = { type: type, id: id, title: title };
    const presets = type === 'creator'
      ? ['作品集与申请方向不匹配，请补充相关作品。', '创作计划过于笼统，请说明具体产出。', '资料不完整，请补充创作经历和代表作。']
      : (type === 'post'
          ? ['内容描述不完整，请补充制作过程或作品说明。', '图文信息不匹配，请调整后重新提交。', '版权信息不明确，请补充来源说明。']
          : (type === 'comment'
              ? ['评论包含广告或引流信息，请修改后再发。', '评论与动态主题无关，请围绕作品交流。', '评论包含不友善表达，请调整语气。']
              : ['图片与文字未能充分说明作品，请补充制作步骤。', '作品信息不完整，请补充尺寸、材料或耗时。', '图片清晰度不足，请重新上传更清晰的封面。']));
    openSheet({
      eyebrow: 'REVIEW ACTION',
      title: '驳回并填写理由',
      body:
        '<p class="confirm-copy">你将驳回 <strong>' + escapeHTML(title) + '</strong>，理由会展示给提交者。</p>' +
        '<div class="reason-presets">' +
          presets.map(function (reason) {
            return '<button class="reason-chip" type="button" data-reason-preset="' +
              escapeAttr(reason) + '">' + escapeHTML(reason) + '</button>';
          }).join('') +
        '</div>' +
        '<div class="form-field">' +
          '<div class="field-label"><label for="auditRejectReason">审核反馈</label>' +
            '<span class="char-count" id="auditRejectCount">0 / 160</span></div>' +
          '<textarea class="text-area" id="auditRejectReason" maxlength="160" ' +
            'placeholder="请写明具体原因，便于创作者修改后重新提交…"></textarea>' +
        '</div>' +
        '<div class="confirm-actions">' +
          '<button class="btn-secondary" type="button" data-sheet-close>取消</button>' +
          '<button class="danger-button" type="button" data-confirm-reject>' + icon('close') + '确认驳回</button>' +
        '</div>'
    });
    const rejectInput = document.getElementById('auditRejectReason');
    document.querySelectorAll('[data-reason-preset]').forEach(function (button) {
      button.addEventListener('click', function () {
        if (!rejectInput) {
          return;
        }
        rejectInput.value = button.getAttribute('data-reason-preset') || '';
        updateCharCount(rejectInput, document.getElementById('auditRejectCount'), 160);
        rejectInput.focus();
      });
    });
    if (rejectInput) {
      rejectInput.addEventListener('input', function () {
        updateCharCount(rejectInput, document.getElementById('auditRejectCount'), 160);
      });
    }
  }

  function confirmRejectReview() {
    const target = state.reviewTarget;
    const input = document.getElementById('auditRejectReason');
    const reason = input ? input.value.trim() : '';
    if (!target) {
      return;
    }
    if (reason.length < 4) {
      showToast('请填写至少 4 个字的驳回理由。', { warm: true });
      if (input) {
        input.focus();
      }
      return;
    }
    state.reviewTarget = null;
    closeSheet({ restoreFocus: false });
    reviewAuditItem(target.type, target.id, 'reject', reason);
  }

  function openResetConfirm() {
    if (API_MODE) {
      showToast('在线数据由服务端保存，不能重置演示数据。', { warm: true });
      return;
    }
    openSheet({
      eyebrow: 'RESET DEMO',
      title: '重置演示数据？',
      body:
        '<p class="confirm-copy">这会清空当前浏览器中此页面的 <strong>localStorage</strong>，包括登录会话、账号、点赞、评论、社区投稿、采购车、体验预约、创作者认证申请、作品审核状态和浏览历史，并立即刷新页面。</p>' +
        '<div class="confirm-actions">' +
          '<button class="btn-secondary" type="button" data-sheet-close>保留数据</button>' +
          '<button class="danger-button" type="button" data-confirm-reset>' + icon('refresh') + '清空并刷新</button>' +
        '</div>'
    });
  }

  function resetDemoData() {
    if (API_MODE) {
      showToast('在线数据不可重置；如需清空测试库，请使用服务端脚本。', { warm: true });
      return;
    }
    try {
      window.localStorage.clear();
    } catch (error) {
      // localStorage 被禁用时仍然刷新，回到无持久化状态。
    }
    state.auditUnlocked = false;
    try {
      window.location.hash = '#/home';
    } catch (error) {
      // 忽略不支持修改 hash 的环境。
    }
    window.location.reload();
  }

  /* ------------------------------------------------------------------------
     11. Sheets for publish, AI and details
     ------------------------------------------------------------------------ */
  function openPublishSheet() {
    if (!isLoggedIn()) {
      openLoginForIntent('community', { type: 'publish' });
      return;
    }
    state.pendingPostImage = '';
    state.imageTokens.post += 1;

    openSheet({
      eyebrow: 'SHARE YOUR CRAFT',
      title: '发布体验',
      body:
        '<form class="compose-form" id="publishForm" novalidate>' +
          '<div class="form-field">' +
            '<div class="field-label">' +
              '<label for="postContent">记录这一刻</label>' +
              '<span class="char-count" id="postContentCount">0 / 280</span>' +
            '</div>' +
            '<textarea class="text-area" id="postContent" name="postContent" maxlength="280" ' +
              'placeholder="今天做了什么？哪怕只是一次不太成功的练习，也值得记录…"></textarea>' +
          '</div>' +
          '<div class="form-field">' +
            '<div class="field-label">配一张图 <span class="optional">可选 · 仅本地预览</span></div>' +
            (isPublicDemo()
              ? publicDemoUploadNoticeHTML()
              : '<input class="file-input" id="postImageInput" type="file" accept="image/*" tabindex="-1" aria-label="选择帖子配图">' +
                '<button class="upload-box" type="button" data-file-trigger="postImageInput">' +
                  '<span class="upload-preview" id="postImagePreview" aria-hidden="true">' + EMPTY_IMAGE_PLACEHOLDER + '</span>' +
                  '<span class="upload-copy">' +
                    '<strong id="postImageTitle">选择一张本地图片</strong>' +
                    '<small id="postImageName">JPG / PNG / WebP · 仅预览，不上传</small>' +
                  '</span>' +
                  '<span class="upload-icon" aria-hidden="true">' + icon('image') + '</span>' +
                '</button>' +
                '<button class="image-remove" id="postImageRemove" type="button" hidden>移除图片</button>') +
          '</div>' +
          '<div class="sheet-form-actions">' +
            '<button class="cancel-button" type="button" data-sheet-close>取消</button>' +
            '<button class="btn-primary" type="submit">' + icon('send') + '提交审核</button>' +
          '</div>' +
          '<p class="publish-note">' + icon('shield') +
            '<span>' + (isPublicDemo()
              ? publicDemoPostNoteHTML()
              : '提交后先做本地 AI 关键词初筛，再进入人工审核。通过前只有你自己可见。') + '</span>' +
          '</p>' +
        '</form>'
    });

    const postContent = document.getElementById('postContent');
    if (postContent) {
      postContent.addEventListener('input', function () {
        updateCharCount(postContent, document.getElementById('postContentCount'), 280);
      });
    }
    const imageInput = document.getElementById('postImageInput');
    if (imageInput) {
      imageInput.addEventListener('change', function () {
        const file = imageInput.files && imageInput.files[0];
        if (file) {
          handleImageSelection('post', file);
        }
      });
    }
    const removeButton = document.getElementById('postImageRemove');
    if (removeButton) {
      removeButton.addEventListener('click', function () {
        removeImage('post');
      });
    }
  }

  function handlePublishSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget instanceof HTMLFormElement
      ? event.currentTarget
      : event.target;
    if (!form || !(form instanceof HTMLFormElement)) {
      return;
    }
    const user = getCurrentUser();
    if (!user) {
      closeSheet({ restoreFocus: false });
      openLoginForIntent('community', { type: 'publish' });
      return;
    }
    const contentInput = form.querySelector('#postContent');
    const content = contentInput ? contentInput.value.trim() : '';

    if (content.length < 2) {
      showToast('再多写几个字，让这条分享更有温度。', { warm: true });
      if (contentInput) {
        contentInput.focus();
      }
      return;
    }

    if (API_MODE) {
      apiSubmitPost(content);
      return;
    }

    const hits = screenContent(content);
    const post = normalizeUserPost({
      id: uniqueId('user-post'),
      authorId: user.id,
      nickname: user.nickname,
      avatar: user.avatar,
      avatarTone: user.avatarTone,
      isCreator: user.isCreator,
      status: 'pending',
      aiStatus: hits.length ? 'flagged' : 'passed',
      aiHits: hits,
      reviewNote: '',
      reviewedAt: null,
      location: user.regionId ? ((getRegion(user.regionId) || {}).name || '湾区') + ' · 手作现场' : '湾区 · 手作现场',
      createdAt: Date.now(),
      topic: '#新手上路',
      content: content,
      image: state.pendingPostImage,
      emoji: '🧵',
      imageTone: 'jade',
      imageCaption: '我刚完成的手作',
      likes: 0
    });

    if (!post) {
      showToast('发布失败，请检查输入内容。', { warm: true });
      return;
    }

    state.userPosts.unshift(post);
    state.communityFilter = 'all';
    const saved = writeJSON(STORAGE.posts, state.userPosts);
    state.pendingPostImage = '';
    state.imageTokens.post += 1;
    renderCommunityFeed();
    closeSheet({ restoreFocus: false });
    renderAuditIfVisible();
    if (hits.length) {
      showToast('动态已提交审核：AI 初筛命中 ' + hits.length + ' 个待复核词。', { warm: true });
    } else {
      showToast(saved ? '动态已提交审核，AI 初筛通过。' : '动态已加入本页，但本地存储写入失败。', {
        warm: !saved
      });
    }

    window.setTimeout(function () {
      if (els.communityFeed) {
        scrollMainToElement(els.communityFeed, 10);
      }
    }, 260);
  }

  function chatMessageNode(role, text) {
    const wrap = document.createElement('div');
    wrap.className = 'chat-message' + (role === 'user' ? ' chat-message--user' : '');

    const avatar = document.createElement('span');
    avatar.className = 'chat-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    avatar.textContent = role === 'user' ? '我' : 'AI';

    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble';
    bubble.textContent = text;

    wrap.appendChild(avatar);
    wrap.appendChild(bubble);
    return wrap;
  }

  function appendChatMessage(role, text) {
    const log = document.getElementById('chatLog');
    if (!log) {
      return;
    }
    log.appendChild(chatMessageNode(role, text));
    window.requestAnimationFrame(function () {
      log.scrollTop = log.scrollHeight;
    });
  }

  function matchFaqAnswer(query) {
    const normalized = String(query || '').toLowerCase().replace(/\s+/g, '');
    if (!normalized) {
      return '你可以试着问我：怎么发布体验、审核要多久、商城怎么买、点赞会不会保存。';
    }

    let best = null;
    let bestScore = 0;

    faqs.forEach(function (faq) {
      let score = 0;
      const question = String(faq.question || '').toLowerCase().replace(/\s+/g, '');
      if (question && normalized.indexOf(question) >= 0) {
        score += 10;
      }
      (Array.isArray(faq.keywords) ? faq.keywords : []).forEach(function (keyword) {
        const key = String(keyword || '').toLowerCase();
        if (key && normalized.indexOf(key) >= 0) {
          score += Math.max(1, key.length);
        }
      });
      if (score > bestScore) {
        best = faq;
        bestScore = score;
      }
    });

    if (best && bestScore > 0) {
      return best.answer;
    }
    return '这个问题我还没学会。当前是纯前端演示版，你可以从下面 5 个常见问题里选一个，我会用本地关键词给你解答。';
  }

  function openAiSheet() {
    openSheet({
      eyebrow: 'LOCAL KEYWORD AI',
      title: 'AI 非遗小助手',
      body:
        '<div class="ai-chat">' +
          '<div class="ai-chat-note">' + icon('sparkles') +
            '<span>演示模式 · 仅用本地关键词匹配，不调用任何 AI 或网络服务。</span>' +
          '</div>' +
          '<div class="chat-log" id="chatLog" role="log" aria-live="polite" aria-label="AI 客服对话记录"></div>' +
          '<div class="chat-suggestions" role="group" aria-label="常见问题">' +
            faqs.map(function (faq) {
              return '<button class="faq-chip" type="button" data-faq-id="' + escapeAttr(faq.id) + '">' +
                escapeHTML(faq.question) + '</button>';
            }).join('') +
          '</div>' +
          '<form class="chat-form" id="aiChatForm">' +
            '<input class="chat-input" id="aiChatInput" type="text" maxlength="120" autocomplete="off" ' +
              'placeholder="输入问题，例如：点赞会保存吗？" aria-label="向 AI 小助手提问">' +
            '<button class="chat-send" type="submit" aria-label="发送问题">' + icon('send') + '</button>' +
          '</form>' +
          '<p class="ai-disclaimer">AI 初筛与客服均为前端关键词模拟，不代表真实 API 或平台审核。</p>' +
        '</div>'
    });

    appendChatMessage(
      'bot',
      '你好，我是湾区非遗的 AI 小助手。这里只做本地问答演示，想问发布、审核、商城，还是本地保存？'
    );
  }

  function handleAiSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget instanceof HTMLFormElement
      ? event.currentTarget
      : event.target;
    if (!form || !(form instanceof HTMLFormElement)) {
      return;
    }
    const input = form.querySelector('#aiChatInput');
    const query = input ? input.value.trim() : '';
    if (!query) {
      return;
    }
    appendChatMessage('user', query);
    appendChatMessage('bot', matchFaqAnswer(query));
    input.value = '';
    input.focus();
  }

  function recordHistory(entry) {
    if (!entry || !entry.key || !entry.title) {
      return;
    }
    const item = {
      key: String(entry.key).slice(0, 80),
      title: String(entry.title).slice(0, 80),
      meta: String(entry.meta || '').slice(0, 80),
      emoji: safeString(entry.emoji, '✦').slice(0, 8),
      tone: toneClass(entry.tone),
      type: safeString(entry.type, 'project'),
      at: Date.now()
    };
    state.history = [item].concat(state.history.filter(function (historyItem) {
      return historyItem.key !== item.key;
    })).slice(0, 12);
    writeJSON(STORAGE.history, state.history);
  }

  function creatorProfileHTML(creator) {
    const region = regions.find(function (item) {
      return item.id === creator.regionId;
    });
    const creatorProjects = creator.projectIds.map(function (projectId) {
      const found = getProject(projectId);
      return found ? found.project : null;
    }).filter(Boolean);
    const creatorExperiences = experiences.filter(function (experience) {
      return experience.creatorId === creator.id;
    });
    const creatorProducts = products.filter(function (product) {
      return product.creatorId === creator.id;
    });
    return (
      '<div class="creator-profile-cover">' +
        artMarkup(
          { image: creator.coverImage, emoji: '✦', tone: creator.avatarTone, imageCaption: creator.title },
          { alt: creator.name, label: region ? region.name : '' }
        ) +
      '</div>' +
      '<div class="creator-profile-head">' +
        '<span class="profile-avatar profile-avatar--creator avatar--' + escapeAttr(creator.avatarTone) + '">' +
          escapeHTML(creator.avatar) + '</span>' +
        '<div><span class="creator-profile-kicker">' + escapeHTML(creator.en) + '</span>' +
          '<h3>' + escapeHTML(creator.name) + '</h3>' +
          '<p>' + escapeHTML(creator.title) + '</p></div>' +
        '<span class="creator-verified">' + icon('verified') + '认证</span>' +
      '</div>' +
      '<p class="creator-profile-bio">' + escapeHTML(creator.bio) + '</p>' +
      '<div class="creator-profile-stats">' +
        '<div><strong>' + creator.years + '</strong><span>年手作</span></div>' +
        '<div><strong>' + creatorProjects.length + '</strong><span>个项目</span></div>' +
        '<div><strong>' + creatorExperiences.length + '</strong><span>场体验</span></div>' +
      '</div>' +
      '<p class="creator-relation-note">项目关联为城市级主理人演示关系，不等同于个人传承人认定。</p>' +
      '<div class="creator-profile-story"><h4>主理人故事</h4><p>' + escapeHTML(creator.story) + '</p></div>' +
      '<div class="creator-profile-honors"><h4>经历与认可</h4><ul>' + creator.honors.map(function (honor) {
        return '<li>' + icon('check') + escapeHTML(honor) + '</li>';
      }).join('') + '</ul></div>' +
      (creatorProjects.length
        ? '<section class="creator-profile-section"><div class="creator-section-head"><h4>代表项目</h4>' +
          '<span>' + creatorProjects.length + ' 项</span></div><div class="creator-project-list">' +
          creatorProjects.map(function (project) {
            return '<button class="creator-project" type="button" data-project-detail="' + escapeAttr(project.id) + '">' +
              '<span class="creator-project-media">' + artMarkup(project, { alt: projectDisplayName(project), preferThumb: true, label: '' }) + '</span>' +
              '<span><small>' + escapeHTML(project.category) + '</small><strong>' +
                escapeHTML(projectDisplayName(project)) + '</strong></span>' + icon('arrow-right', 'icon--small') + '</button>';
          }).join('') + '</div></section>'
        : '') +
      (creatorExperiences.length
        ? '<section class="creator-profile-section"><div class="creator-section-head"><h4>线下体验</h4>' +
          '<span>可预约</span></div>' + creatorExperiences.map(function (experience) {
            return '<button class="creator-experience" type="button" data-experience-detail="' +
              escapeAttr(experience.id) + '"><span>' + escapeHTML(experience.title) + '</span>' +
              '<small>' + escapeHTML(experience.region) + ' · ¥' + priceText(experience.price) + '</small>' +
              icon('arrow-right', 'icon--small') + '</button>';
          }).join('') + '</section>'
        : '') +
      (creatorProducts.length
        ? '<section class="creator-profile-section"><div class="creator-section-head"><h4>材料包</h4>' +
          '<span>' + creatorProducts.length + ' 件</span></div>' + creatorProducts.map(function (product) {
            return '<button class="creator-experience" type="button" data-product-detail="' +
              escapeAttr(product.id) + '"><span>' + escapeHTML(product.name) + '</span>' +
              '<small>¥' + priceText(product.price) + ' · 可溯源</small>' +
              icon('arrow-right', 'icon--small') + '</button>';
          }).join('') + '</section>'
        : '') +
      speakTextBlockHTML('creatorSpeakText', creator.name + '。' + creator.title + '。' + creator.bio + '。' + creator.story) +
      '<div class="detail-utility-row">' + speakButtonsHTML('#creatorSpeakText') + '</div>' +
      '<div class="detail-footnote">' + icon('shield') +
        '<span>传承人资料为演示内容，不构成官方认定或人物背书；正式上线需完成身份与项目授权审核。</span>' +
      '</div>' +
      (API_MODE
        ? '<div class="detail-actions"><button class="btn-secondary" type="button" ' +
          'data-report-target="creator" data-report-id="' + escapeAttr(creator.id) + '">' +
          icon('shield') + '举报该创作者</button></div>'
        : '') +
      '<button class="btn-secondary creator-profile-close" type="button" data-sheet-close>收起</button>'
    );
  }

  function openCreatorProfile(creatorId) {
    const creator = getCreator(creatorId);
    if (!creator) {
      showToast('未找到这位传承人。', { warm: true });
      return;
    }
    recordHistory({
      key: 'creator:' + creator.id,
      title: creator.name,
      meta: creator.title,
      emoji: creator.avatar,
      tone: creator.avatarTone,
      type: 'creator'
    });
    openSheet({
      eyebrow: 'INHERITOR · 项目传承人',
      title: '传承人档案',
      body: creatorProfileHTML(creator)
    });
  }

  function openProjectDetail(projectId) {
    const found = getProject(projectId);
    if (!found) {
      return;
    }
    const project = found.project;
    const region = found.region;
    if (project.detailPending && !project.detail) {
      showToast('正在加载详细介绍…', { warm: true });
      ensureProjectDetails(region.id).then(function (ok) {
        if (ok) openProjectDetail(projectId);
        else showToast('详细介绍加载失败，请稍后重试。', { warm: true });
      });
      return;
    }
    const levelLabel = projectLevelSummary(project);
    const displayName = projectDisplayName(project);

    recordHistory({
      key: 'project:' + project.id,
      title: displayName,
      meta: region.name + ' · ' + project.category,
      emoji: project.emoji,
      tone: project.tone,
      type: 'project'
    });

    openSheet({
      eyebrow: region.en + ' · ' + project.category,
      title: '非遗项目',
      body:
        '<div class="detail-sheet-cover">' +
          artMarkup(project, {
            alt: displayName,
            label: project.imageCaption || (projectIsStub(project) && !safeImageUrl(project.image)
              ? '资料待补充'
              : (region.name + ' · ' + project.category)),
            tag: '非遗项目'
          }) +
        '</div>' +
        '<div class="detail-kickers">' +
          '<span class="detail-kicker">' + escapeHTML(project.category) + '</span>' +
          (levelLabel
            ? '<span class="detail-kicker detail-kicker--level">' + escapeHTML(levelLabel) + '</span>'
            : '') +
          '<span class="detail-kicker detail-kicker--region">' + escapeHTML(region.name) + '</span>' +
        '</div>' +
        '<h3 class="detail-title">' + escapeHTML(displayName) + '</h3>' +
        '<p class="detail-intro">' + escapeHTML(projectIntroText(project)) + '</p>' +
        '<div class="detail-divider" aria-hidden="true"></div>' +
        '<p class="detail-text">' + nl2br(projectDetailText(project)) + '</p>' +
        (getCreatorForProject(project)
          ? '<button class="detail-creator" type="button" data-creator-profile="' +
            escapeAttr(project.creatorId) + '">' +
            '<span class="avatar-mini avatar--' + escapeAttr(getCreatorForProject(project).avatarTone) + '">' +
              escapeHTML(getCreatorForProject(project).avatar) + '</span>' +
            '<span><small>项目关联主理人 · ' +
              escapeHTML((getProjectCreatorRelation(project.id) || {}).status === 'confirmed' ? '已人工确认' : '城市级演示关系') +
              '</small><strong>' +
              escapeHTML(getCreatorForProject(project).name) + '</strong>' +
              '<em>' + escapeHTML(getCreatorForProject(project).title) + '</em></span>' +
            icon('arrow-right', 'icon--small') +
          '</button>'
          : '') +
        imageCreditMarkup(project.image) +
        registryInfoMarkup(project) +
        contentSourceMarkup(project) +
        speakTextBlockHTML('projectSpeakText', displayName + '。' + project.intro + '。' + project.detail) +
        detailUtilityRowHTML({
          type: 'project',
          id: project.id,
          name: displayName,
          speakTarget: '#projectSpeakText',
          mapView: true
        }) +
        '<div class="detail-footnote">' + icon('pin') +
          '<span>' + ((project.source && project.source.type === 'web')
            ? '内容参考网络公开资料整理；图片来自网络公开来源（' + escapeHTML(project.imageCaption || '网络公开来源图') + '），版权与肖像权利待核验，不声称官方授权。详见首页「资料与图片来源」。'
            : '内容参考公开非遗资料整理；图片来自用户提供资料或示意图，不声称拍摄于对应项目现场。详见首页「资料与图片来源」。') + '</span>' +
        '</div>' +
        '<div class="detail-actions">' +
          '<button class="btn-primary" type="button" data-sheet-close>完成浏览</button>' +
          '<button class="btn-secondary" type="button" data-sheet-close>收起</button>' +
        '</div>'
    });
  }

  function openLatestDetail(workId) {
    const work = getLatestWork(workId);
    if (!work) {
      return;
    }
    recordHistory({
      key: 'work:' + work.id,
      title: work.title,
      meta: work.creator + ' · ' + work.region + ' · ' + work.tag,
      emoji: work.emoji,
      tone: work.tone,
      type: 'work'
    });

    openSheet({
      eyebrow: 'FRESH FROM THE WORKSHOP',
      title: '作品详情',
      body:
        '<div class="detail-sheet-cover">' +
          artMarkup(work, {
            alt: work.title,
            label: work.region + ' · ' + work.tag,
            tag: '最新作品'
          }) +
        '</div>' +
        '<div class="detail-kickers">' +
          '<span class="detail-kicker">' + escapeHTML(work.tag) + '</span>' +
          '<span class="detail-kicker detail-kicker--region">' + escapeHTML(work.region) + '</span>' +
        '</div>' +
        '<h3 class="detail-title">' + escapeHTML(work.title) + '</h3>' +
        '<p class="detail-intro">' + escapeHTML(work.intro) + '</p>' +
        '<div class="detail-work-meta">' +
          '<span class="avatar-mini" aria-hidden="true">' + escapeHTML(firstCharacter(work.creator)) + '</span>' +
          '<span>' + escapeHTML(work.creator) + '</span>' +
          '<span aria-hidden="true">·</span>' +
          '<span>来自' + escapeHTML(work.region) + '的手作记录</span>' +
        '</div>' +
        imageCreditMarkup(work.image) +
        '<div class="detail-footnote">' + icon('sparkles') +
          '<span>这是一条演示作品。首页卡片与社区内容各自独立，均为本地模拟数据。</span>' +
        '</div>' +
        '<div class="detail-actions">' +
          '<button class="btn-primary" type="button" data-sheet-close>完成浏览</button>' +
        '</div>'
    });
  }

  /* ------------------------------------------------------------------------
     12. Navigation & global events
     ------------------------------------------------------------------------ */
  function parseRoute() {
    const raw = window.location.hash || '';
    if (raw.indexOf('#/') !== 0) {
      return null;
    }
    try {
      const value = decodeURIComponent(raw.slice(2)).replace(/\/+$/, '');
      const routeValue = value.split('?')[0];
      if (!routeValue || routeValue === 'home') {
        return 'home';
      }
      return ROUTES.indexOf(routeValue) >= 0 ? routeValue : null;
    } catch (error) {
      return null;
    }
  }

  function navigate(route, options) {
    const opts = options || {};
    if (ROUTES.indexOf(route) < 0) {
      route = 'home';
    }

    if (route === 'audit' && !state.auditUnlocked) {
      showToast('审核入口尚未解锁。', { warm: true });
      route = 'profile';
    }
    if (route === 'creator' && !isLoggedIn()) {
      state.loginReturnRoute = 'creator';
      state.authIntent = { type: 'creator' };
      route = 'login';
    }

    const targetHash = '#/' + route;
    if (window.location.hash === targetHash) {
      renderRoute(route);
      return;
    }

    if (opts.replace) {
      try {
        window.history.replaceState(null, '', targetHash);
        renderRoute(route);
      } catch (error) {
        window.location.hash = targetHash;
      }
      return;
    }
    window.location.hash = targetHash;
  }

  function renderRoute(route, options) {
    const opts = options || {};
    if (ROUTES.indexOf(route) < 0) {
      route = 'home';
    }
    if (route === 'creator' && !isLoggedIn()) {
      state.loginReturnRoute = 'creator';
      state.authIntent = { type: 'creator' };
      route = 'login';
      try {
        window.history.replaceState(null, '', '#/login');
      } catch (error) {
        // hash 更新失败时仍显示登录页。
      }
    }
    if (route === 'audit' && !state.auditUnlocked) {
      route = 'profile';
      try {
        window.history.replaceState(null, '', '#/profile');
      } catch (error) {
        // 忽略。
      }
    }

    if (state.sheetOpen) {
      closeSheet({ restoreFocus: false });
    }

    if (state.route === 'login' && route !== 'login') {
      if (state.loginCompleting) {
        state.loginCompleting = false;
      } else {
        // 浏览器返回等非登录成功路径：丢弃未完成的登录意图，避免之后误触发点赞/发帖。
        state.loginReturnRoute = '';
        state.authIntent = null;
      }
    }

    if (state.route && state.route !== route) {
      state.pageScroll[state.route] = els.appMain.scrollTop;
      resetVersionCounter();
    }

    const previousRoute = state.route;
    state.route = route;
    setPageHeader(route);
    setActiveTab(route);

    els.pages.forEach(function (page) {
      const active = page.getAttribute('data-page') === route;
      page.classList.toggle('is-active', active);
    });

    if (els.communityFabs) {
      els.communityFabs.hidden = route !== 'community';
    }
    if (els.mallFabs) {
      els.mallFabs.hidden = route !== 'mall';
    }

    if (route === 'community') {
      renderCommunityFeed();
    } else if (route === 'profile') {
      renderProfile();
    } else if (route === 'mall') {
      renderMall();
    } else if (route === 'search') {
      renderSearchPage();
    } else if (route === 'login') {
      renderLoginPage();
    } else if (route === 'creator') {
      renderCreatorCenter();
    } else if (route === 'audit') {
      renderAudit();
      // 跨上下文审核：进入审核台时显式重取队列（bootstrap 可能是旧快照）。
      if (API_MODE) {
        apiRefreshAuditQueue().then(function () {
          if (state.route === 'audit') {
            renderAudit();
          }
        });
      }
    } else if (route === 'home') {
      renderExperiences();
      ensureMapEngine();
      window.requestAnimationFrame(resizeMap);
    }

    // API 模式：非首次渲染时刷新服务端事实（跨浏览器上下文可见性，契约 C3/C4/C5）。
    if (API_MODE && state.initialised) {
      apiSyncServerState();
    }

    const isFocusRoute = FOCUS_ROUTES.indexOf(route) >= 0;
    const scrollTarget = isFocusRoute
      ? 0
      : (opts.initial ? 0 : (state.pageScroll[route] || 0));

    window.requestAnimationFrame(function () {
      els.appMain.scrollTop = scrollTarget;
      if (route === 'home') {
        window.requestAnimationFrame(resizeMap);
      }
    });

    if (previousRoute !== route) {
      els.appMain.focus({ preventScroll: true });
    }
  }

  function resetVersionCounter() {
    window.clearTimeout(state.versionResetTimer);
    state.versionClicks = 0;
  }

  function getFocusBackTarget() {
    if (state.route === 'login' && !isLoggedIn()) {
      const target = state.loginReturnRoute;
      return ['home', 'community', 'mall', 'profile', 'search'].indexOf(target) >= 0 ? target : 'profile';
    }
    if (state.route === 'search') {
      return ['home', 'community', 'mall', 'profile'].indexOf(state.searchReturnRoute) >= 0
        ? state.searchReturnRoute
        : 'home';
    }
    return 'profile';
  }

  function goToRoute(route) {
    if (route === 'creator' && !isLoggedIn()) {
      openLoginForIntent('creator', { type: 'creator' });
      return;
    }
    if (route === state.route) {
      if (els.sheetOpen) {
        closeSheet();
      }
      els.appMain.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    navigate(route);
  }

  function handleHashChange() {
    if (window.location.hash === '#appMain') {
      try {
        els.appMain.focus({ preventScroll: false });
      } catch (error) {
        // 忽略聚焦失败。
      }
      return;
    }

    const route = parseRoute();
    if (!route) {
      navigate('home', { replace: true });
      return;
    }
    if (route === 'audit' && !state.auditUnlocked) {
      showToast('请先在「我的」页连续轻点版本号 5 次解锁。', { warm: true });
      navigate('profile', { replace: true });
      return;
    }
    if (route === 'creator' && !isLoggedIn()) {
      openLoginForIntent('creator', { type: 'creator' });
      return;
    }
    renderRoute(route);
    handleShareLink();
  }

  function handleHeaderBack() {
    const target = getFocusBackTarget();
    if (state.route === 'login') {
      state.loginReturnRoute = '';
      state.authIntent = null;
    }
    navigate(target);
  }

  function handleLogout(nextRoute) {
    const target = nextRoute || 'profile';
    if (API_MODE) {
      apiLogoutAndReload();
      return;
    }
    state.sessionAccountId = '';
    state.likedPosts = new Set();
    state.loginReturnRoute = '';
    state.authIntent = null;
    saveSession();
    clearOtpTimer();
    navigate(target);
    showToast('已退出登录。');
  }

  function handleDocumentClick(event) {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    if (target.closest('[data-sheet-close]')) {
      event.preventDefault();
      closeSheet();
      return;
    }

    const favoriteButton = target.closest('[data-favorite]');
    if (favoriteButton) {
      event.preventDefault();
      toggleFavorite(
        favoriteButton.getAttribute('data-favorite-type'),
        favoriteButton.getAttribute('data-favorite-id'),
        favoriteButton
      );
      return;
    }

    if (target.closest('[data-a11y-toggle]')) {
      event.preventDefault();
      toggleA11yMode();
      return;
    }

    const speakButton = target.closest('[data-speak]');
    if (speakButton) {
      event.preventDefault();
      startSpeech(speakButton);
      return;
    }

    if (target.closest('[data-speak-stop]')) {
      event.preventDefault();
      stopSpeech();
      showToast('已停止朗读。');
      return;
    }

    const shareButton = target.closest('[data-share]');
    if (shareButton) {
      event.preventDefault();
      shareTarget(
        shareButton.getAttribute('data-share-type'),
        shareButton.getAttribute('data-share-id'),
        shareButton.getAttribute('data-share-name')
      );
      return;
    }

    const mapViewButton = target.closest('[data-map-view]');
    if (mapViewButton) {
      event.preventDefault();
      focusProjectOnMap(mapViewButton.getAttribute('data-map-view-id'));
      return;
    }

    if (target.closest('#headerBack')) {
      event.preventDefault();
      handleHeaderBack();
      return;
    }

    if (target.closest('[data-login-open]')) {
      event.preventDefault();
      openLoginForIntent(state.route === 'login' ? 'profile' : state.route, null);
      return;
    }

    if (target.closest('[data-demo-session]')) {
      event.preventDefault();
      startPublicDemoSession();
      return;
    }

    if (target.closest('[data-dismiss-public-demo]')) {
      event.preventDefault();
      dismissPublicDemoBanner();
      return;
    }

    if (target.closest('[data-auth-wechat]')) {
      event.preventDefault();
      handleWechatDemoLogin();
      return;
    }

    if (target.closest('[data-demo-login]')) {
      event.preventDefault();
      handleCreatorDemoLogin();
      return;
    }

    if (target.closest('[data-send-code]')) {
      event.preventDefault();
      handleSendCode();
      return;
    }

    if (target.closest('[data-switch-account]')) {
      event.preventDefault();
      handleLogout('login');
      return;
    }

    if (target.closest('[data-logout]')) {
      event.preventDefault();
      handleLogout('profile');
      return;
    }

    if (target.closest('[data-open-work-upload]')) {
      event.preventDefault();
      openWorkUploadSheet();
      return;
    }

    if (target.closest('[data-open-sources]')) {
      event.preventDefault();
      openSourcesSheet();
      return;
    }

    if (target.closest('[data-version-trigger]')) {
      event.preventDefault();
      handleVersionClick();
      return;
    }

    const searchTrigger = target.closest('[data-open-search]');
    if (searchTrigger) {
      event.preventDefault();
      openSearchPage(searchTrigger.getAttribute('data-search-filter') || 'all', '');
      return;
    }

    const searchTypeButton = target.closest('[data-search-type]');
    if (searchTypeButton) {
      event.preventDefault();
      const type = searchTypeButton.getAttribute('data-search-type');
      if (SEARCH_TYPES.some(function (item) { return item.id === type; })) {
        state.searchType = type;
        if (type === 'products') {
          state.searchRegion = 'all';
        }
        document.querySelectorAll('[data-search-type]').forEach(function (button) {
          const active = button === searchTypeButton;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        document.querySelectorAll('[data-search-region]').forEach(function (button) {
          const active = button.getAttribute('data-search-region') === state.searchRegion;
          button.classList.toggle('is-active', active);
          button.setAttribute('aria-pressed', String(active));
        });
        renderSearchResults();
      }
      return;
    }

    const searchRegionButton = target.closest('[data-search-region]');
    if (searchRegionButton) {
      event.preventDefault();
      state.searchRegion = searchRegionButton.getAttribute('data-search-region') || 'all';
      document.querySelectorAll('[data-search-region]').forEach(function (button) {
        const active = button === searchRegionButton;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
      renderSearchResults();
      return;
    }

    if (target.closest('[data-search-clear]')) {
      event.preventDefault();
      state.searchQuery = '';
      const input = document.getElementById('globalSearchInput');
      if (input) {
        input.value = '';
        input.focus();
      }
      renderSearchResults();
      return;
    }

    if (target.closest('[data-search-reset]')) {
      event.preventDefault();
      state.searchType = 'all';
      state.searchRegion = 'all';
      state.searchQuery = '';
      renderSearchPage();
      return;
    }

    const suggestButton = target.closest('[data-search-suggest]');
    if (suggestButton) {
      event.preventDefault();
      state.searchType = 'all';
      state.searchRegion = 'all';
      state.searchQuery = suggestButton.getAttribute('data-search-suggest') || '';
      renderSearchPage();
      return;
    }

    const searchProject = target.closest('[data-search-project]');
    if (searchProject) {
      openProjectDetail(searchProject.getAttribute('data-search-project'));
      return;
    }

    const searchProduct = target.closest('[data-search-product]');
    if (searchProduct) {
      openProductDetail(searchProduct.getAttribute('data-search-product'));
      return;
    }

    const searchExperience = target.closest('[data-search-experience]');
    if (searchExperience) {
      openExperienceDetail(searchExperience.getAttribute('data-search-experience'));
      return;
    }

    const searchPost = target.closest('[data-search-post]');
    if (searchPost) {
      openPostDetail(searchPost.getAttribute('data-search-post'));
      return;
    }

    const mallFilterButton = target.closest('[data-mall-filter]');
    if (mallFilterButton) {
      event.preventDefault();
      const filter = mallFilterButton.getAttribute('data-mall-filter') || 'all';
      if (['all', '入门', '中等', '进阶'].indexOf(filter) >= 0) {
        state.mallFilter = filter;
        renderMall();
      }
      return;
    }

    const addCartButton = target.closest('[data-add-cart]');
    if (addCartButton) {
      event.preventDefault();
      addToCart(addCartButton.getAttribute('data-add-cart'), 1);
      return;
    }

    const productButton = target.closest('[data-product-detail]');
    if (productButton) {
      event.preventDefault();
      openProductDetail(productButton.getAttribute('data-product-detail'));
      return;
    }

    const experienceButton = target.closest('[data-experience-detail]');
    if (experienceButton) {
      event.preventDefault();
      openExperienceDetail(experienceButton.getAttribute('data-experience-detail'));
      return;
    }

    const loginBooking = target.closest('[data-login-booking]');
    if (loginBooking) {
      event.preventDefault();
      openLoginForIntent(state.route, {
        type: 'booking',
        experienceId: loginBooking.getAttribute('data-login-booking')
      });
      return;
    }

    const loginComment = target.closest('[data-login-comment]');
    if (loginComment) {
      event.preventDefault();
      openLoginForIntent(state.route, {
        type: 'comment',
        postId: loginComment.getAttribute('data-login-comment')
      });
      return;
    }

    const openPostButton = target.closest('[data-open-post]');
    if (openPostButton) {
      event.preventDefault();
      openPostDetail(openPostButton.getAttribute('data-open-post'));
      return;
    }

    if (target.closest('[data-open-cart]')) {
      event.preventDefault();
      openCartSheet();
      return;
    }

    const cartMinus = target.closest('[data-cart-dec]');
    if (cartMinus) {
      event.preventDefault();
      const productId = cartMinus.getAttribute('data-cart-dec');
      const item = state.cart.find(function (entry) { return entry.productId === productId; });
      if (item && item.quantity > 1) {
        setCartQuantity(productId, item.quantity - 1);
      }
      return;
    }

    const cartPlus = target.closest('[data-cart-inc]');
    if (cartPlus) {
      event.preventDefault();
      const productId = cartPlus.getAttribute('data-cart-inc');
      const item = state.cart.find(function (entry) { return entry.productId === productId; });
      if (item) {
        setCartQuantity(productId, item.quantity + 1);
      }
      return;
    }

    const cartRemove = target.closest('[data-cart-remove]');
    if (cartRemove) {
      event.preventDefault();
      removeCartItem(cartRemove.getAttribute('data-cart-remove'));
      return;
    }

    if (target.closest('[data-copy-cart]')) {
      event.preventDefault();
      copyCartList();
      return;
    }

    if (target.closest('[data-clear-cart]')) {
      event.preventDefault();
      clearCart();
      return;
    }

    if (target.closest('[data-open-profile-edit]')) {
      event.preventDefault();
      openProfileEditSheet();
      return;
    }

    if (target.closest('[data-open-account]')) {
      event.preventDefault();
      openAccountSheet();
      return;
    }

    const scrollProfileButton = target.closest('[data-scroll-profile]');
    if (scrollProfileButton) {
      event.preventDefault();
      const selector = scrollProfileButton.getAttribute('data-scroll-profile');
      const targetElement = selector ? document.querySelector(selector) : null;
      if (targetElement) {
        scrollMainToElement(targetElement, 12);
      }
      return;
    }

    if (target.closest('[data-add-calendar]')) {
      event.preventDefault();
      const calendarButton = target.closest('[data-add-calendar]');
      downloadBookingCalendar(calendarButton.getAttribute('data-add-calendar'));
      return;
    }

    if (target.closest('[data-cancel-booking]')) {
      event.preventDefault();
      const bookingButton = target.closest('[data-cancel-booking]');
      cancelBooking(bookingButton.getAttribute('data-cancel-booking'));
      return;
    }

    if (target.closest('[data-share-app]')) {
      event.preventDefault();
      shareAppPage();
      return;
    }

    const reportTargetButton = target.closest('[data-report-target]');
    if (reportTargetButton) {
      event.preventDefault();
      openReportSheet(
        reportTargetButton.getAttribute('data-report-target'),
        reportTargetButton.getAttribute('data-report-id')
      );
      return;
    }

    const resolveReportButton = target.closest('[data-resolve-report]');
    if (resolveReportButton) {
      event.preventDefault();
      apiResolveReport(resolveReportButton.getAttribute('data-resolve-report'));
      return;
    }

    const routeLink = target.closest('[data-route]');
    if (routeLink) {
      event.preventDefault();
      const route = routeLink.getAttribute('data-route');
      if (route && ROUTES.indexOf(route) >= 0) {
        goToRoute(route);
      }
      return;
    }

    if (target.closest('#composeFab')) {
      openPublishSheet();
      return;
    }

    if (target.closest('#aiFab')) {
      openAiSheet();
      return;
    }

    if (target.closest('#viewRegionBtn')) {
      scrollToRegionProjects();
      return;
    }

    const filterButton = target.closest('[data-feed-filter]');
    if (filterButton) {
      const filter = filterButton.getAttribute('data-feed-filter');
      if (filter === 'all' || filter === 'creator') {
        state.communityFilter = filter;
        renderCommunityFeed();
      }
      return;
    }

    const loadMoreButton = target.closest('[data-load-more-projects]');
    if (loadMoreButton) {
      event.preventDefault();
      loadMoreRegionProjects();
      return;
    }

    const chip = target.closest('[data-region-chip]');
    if (chip) {
      selectRegion(chip.getAttribute('data-region-chip'));
      return;
    }

    const mapCategoryButton = target.closest('[data-map-category]');
    if (mapCategoryButton) {
      setMapCategory(mapCategoryButton.getAttribute('data-map-category') || 'all');
      return;
    }

    const mapLayerTab = target.closest('[data-map-layer]');
    if (mapLayerTab) {
      const nextLayer = mapLayerTab.getAttribute('data-map-layer');
      if (MAP_LAYERS[nextLayer]) {
        state.mapLayer = nextLayer;
        buildFallbackMap();
        renderMapCategories();
        dismissMapHint();
        announceMap(MAP_LAYERS[nextLayer].label + '图层');
      }
      return;
    }

    const mapProjectCluster = target.closest('[data-map-project-cluster]');
    if (mapProjectCluster) {
      const regionId = mapProjectCluster.getAttribute('data-map-project-cluster');
      selectRegion(regionId);
      const region = getRegion(regionId);
      showToast(region ? '已展开' + region.name + '的 ' + region.projects.length + ' 个非遗项目。' : '已展开城市项目。');
      return;
    }

    const mapProject = target.closest('[data-map-project]');
    if (mapProject) {
      openProjectDetail(mapProject.getAttribute('data-map-project'));
      return;
    }

    const mapExperience = target.closest('[data-map-experience]');
    if (mapExperience) {
      openExperienceDetail(mapExperience.getAttribute('data-map-experience'));
      return;
    }

    const mapCreator = target.closest('[data-map-creator]');
    if (mapCreator) {
      openCreatorProfile(mapCreator.getAttribute('data-map-creator'));
      return;
    }

    const creatorProfileButton = target.closest('[data-creator-profile]');
    if (creatorProfileButton) {
      openCreatorProfile(creatorProfileButton.getAttribute('data-creator-profile'));
      return;
    }

    if (target.closest('[data-map-locate]')) {
      requestUserLocation();
      return;
    }

    const experienceInterest = target.closest('[data-experience-interest]');
    if (experienceInterest) {
      state.experienceInterest = experienceInterest.getAttribute('data-experience-interest') || 'all';
      renderExperiences();
      return;
    }

    if (target.closest('[data-experience-near]')) {
      if (!state.userLocation) {
        state.experienceNear = true;
        requestUserLocation();
        return;
      }
      state.experienceNear = !state.experienceNear;
      renderExperiences();
      return;
    }

    if (target.closest('[data-checkout-cart]')) {
      openCheckoutSheet();
      return;
    }

    if (target.closest('[data-open-orders]')) {
      openOrdersSheet();
      return;
    }

    const paymentConfirm = target.closest('[data-payment-confirm]');
    if (paymentConfirm) {
      payOrder(paymentConfirm.getAttribute('data-payment-confirm'));
      return;
    }

    const orderPay = target.closest('[data-order-pay]');
    if (orderPay) {
      closeSheet({ restoreFocus: false });
      const orderId = orderPay.getAttribute('data-order-pay');
      window.setTimeout(function () { openPaymentSheet(orderId); }, 80);
      return;
    }

    const orderCancel = target.closest('[data-order-cancel]');
    if (orderCancel) {
      cancelOrder(orderCancel.getAttribute('data-order-cancel'));
      return;
    }

    const orderComplete = target.closest('[data-order-complete]');
    if (orderComplete) {
      completeOrder(orderComplete.getAttribute('data-order-complete'));
      return;
    }

    const orderAfterSale = target.closest('[data-order-aftersale]');
    if (orderAfterSale) {
      requestAfterSale(orderAfterSale.getAttribute('data-order-aftersale'));
      return;
    }

    const orderDetail = target.closest('[data-order-detail]');
    if (orderDetail) {
      openOrderDetail(orderDetail.getAttribute('data-order-detail'));
      return;
    }

    const auditOrderShip = target.closest('[data-audit-order-ship]');
    if (auditOrderShip) {
      shipOrder(auditOrderShip.getAttribute('data-audit-order-ship'));
      return;
    }

    const auditOrderRefund = target.closest('[data-audit-order-refund]');
    if (auditOrderRefund) {
      refundOrder(auditOrderRefund.getAttribute('data-audit-order-refund'));
      return;
    }

    if (target.closest('[data-open-verification]')) {
      openVerificationSheet();
      return;
    }

    const mapJump = target.closest('[data-map-jump]');
    if (mapJump) {
      event.preventDefault();
      const jump = mapJump.getAttribute('data-map-jump');
      if (jump === 'projects') {
        scrollToRegionProjects();
      } else if (jump === 'experiences') {
        const experienceSection = document.getElementById('experienceSection');
        if (experienceSection) {
          scrollMainToElement(experienceSection, 14);
        }
      } else if (jump === 'creator') {
        goToRoute('creator');
      } else {
        const mapCard = document.querySelector('.map-section');
        if (mapCard) {
          scrollMainToElement(mapCard, 14);
        }
      }
      return;
    }

    if (target.closest('[data-map-zoom-in]')) {
      dismissMapHint();
      zoomMapByStep(0.2);
      return;
    }

    if (target.closest('[data-map-zoom-out]')) {
      dismissMapHint();
      zoomMapByStep(-0.2);
      return;
    }

    if (target.closest('[data-map-zoom-reset]')) {
      resetMapView();
      return;
    }

    if (target.closest('[data-map-hint-close]')) {
      dismissMapHint();
      return;
    }

    const mapRegion = target.closest('[data-map-region]');
    if (mapRegion) {
      selectRegion(mapRegion.getAttribute('data-map-region'));
      return;
    }

    const projectButton = target.closest('[data-project-detail]');
    if (projectButton) {
      openProjectDetail(projectButton.getAttribute('data-project-detail'));
      return;
    }

    const latestButton = target.closest('[data-latest-id]');
    if (latestButton) {
      openLatestDetail(latestButton.getAttribute('data-latest-id'));
      return;
    }

    const likeButton = target.closest('[data-like-post]');
    if (likeButton) {
      toggleLike(likeButton.getAttribute('data-like-post'), likeButton);
      return;
    }

    const fileTrigger = target.closest('[data-file-trigger]');
    if (fileTrigger) {
      const inputId = fileTrigger.getAttribute('data-file-trigger');
      const input = inputId ? document.getElementById(inputId) : null;
      if (input) {
        input.click();
      }
      return;
    }

    const faqButton = target.closest('[data-faq-id]');
    if (faqButton) {
      const faq = faqs.find(function (item) {
        return item.id === faqButton.getAttribute('data-faq-id');
      });
      if (faq) {
        appendChatMessage('user', faq.question);
        appendChatMessage('bot', faq.answer);
      }
      return;
    }

    const auditTabButton = target.closest('[data-audit-tab]');
    if (auditTabButton) {
      const tab = auditTabButton.getAttribute('data-audit-tab');
      if (REVIEW_TABS.some(function (item) { return item.id === tab; })) {
        state.auditTab = tab;
        if (API_MODE) {
          // 跨上下文审核：切 tab 时重取一次队列，避免看到旧快照。
          apiRefreshAuditQueue().then(function () {
            renderAudit();
          });
        } else {
          renderAudit();
        }
      }
      return;
    }

    const auditButton = target.closest('[data-audit-action]');
    if (auditButton) {
      const type = auditButton.getAttribute('data-audit-type');
      const id = auditButton.getAttribute('data-target-id');
      const action = auditButton.getAttribute('data-audit-action');
      if (type && id && action === 'approve') {
        reviewAuditItem(type, id, 'approve');
      } else if (type && id && action === 'reject') {
        openRejectReviewSheet(type, id);
      }
      return;
    }

    if (target.closest('[data-confirm-reject]')) {
      confirmRejectReview();
      return;
    }

    if (target.closest('[data-reset-demo]')) {
      openResetConfirm();
      return;
    }

    if (target.closest('[data-confirm-reset]')) {
      resetDemoData();
    }
  }

  function handleDocumentKeydown(event) {
    if (state.sheetOpen) {
      handleSheetKeydown(event);
      return;
    }
    if (handleMapKeydown(event)) {
      return;
    }

    if ((event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') && event.target instanceof Element) {
      const regionGroup = event.target.closest('[data-map-region]');
      if (regionGroup) {
        event.preventDefault();
        selectRegion(regionGroup.getAttribute('data-map-region'));
        return;
      }
      const clusterMarker = event.target.closest('[data-map-project-cluster]');
      if (clusterMarker) {
        event.preventDefault();
        selectRegion(clusterMarker.getAttribute('data-map-project-cluster'));
        return;
      }
      const projectMarker = event.target.closest('[data-map-project]');
      if (projectMarker) {
        event.preventDefault();
        openProjectDetail(projectMarker.getAttribute('data-map-project'));
        return;
      }
      const experienceMarker = event.target.closest('[data-map-experience]');
      if (experienceMarker) {
        event.preventDefault();
        openExperienceDetail(experienceMarker.getAttribute('data-map-experience'));
        return;
      }
      const creatorMarker = event.target.closest('[data-map-creator]');
      if (creatorMarker) {
        event.preventDefault();
        openCreatorProfile(creatorMarker.getAttribute('data-map-creator'));
      }
    }
  }

  function handleDocumentSubmit(event) {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) {
      return;
    }
    if (form.id === 'publishForm') {
      handlePublishSubmit(event);
    } else if (form.id === 'uploadWorkForm') {
      handleWorkSubmit(event);
    } else if (form.id === 'creatorApplicationForm') {
      handleCreatorApplicationSubmit(event);
    } else if (form.id === 'loginPhoneForm') {
      handleLoginSubmit(event);
    } else if (form.id === 'bookingForm') {
      handleBookingSubmit(event);
    } else if (form.id === 'commentForm') {
      handleCommentSubmit(event);
    } else if (form.id === 'profileEditForm') {
      handleProfileEditSubmit(event);
    } else if (form.id === 'checkoutForm') {
      handleCheckoutSubmit(event);
    } else if (form.id === 'verificationForm') {
      handleVerificationSubmit(event);
    } else if (form.id === 'reportForm') {
      handleReportSubmit(event);
    } else if (form.id === 'aiChatForm') {
      handleAiSubmit(event);
    }
  }

  function bindEvents() {
    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('keydown', handleDocumentKeydown);
    document.addEventListener('submit', handleDocumentSubmit);
    bindMapGestures();
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('resize', debounceResize, { passive: true });
    window.addEventListener('orientationchange', function () {
      window.setTimeout(resizeMap, 180);
    });
  }

  function canUseServiceWorker() {
    if (API_MODE) {
      // API 模式需要与服务端 bootstrap/接口同版本，禁用 SW 壳层缓存（sw.js 本身仍保留静态策略）。
      return false;
    }
    if (window.HERITAGE_SINGLE_FILE || !('serviceWorker' in navigator)) {
      return false;
    }
    return window.location.protocol === 'http:' || window.location.protocol === 'https:';
  }

  function requestRuntimePrewarm() {
    if (!('serviceWorker' in navigator)) {
      return;
    }
    const urls = [];
    Array.from(document.scripts).forEach(function (script) {
      const src = script.getAttribute('src');
      if (src && /(?:^|\/)(?:data|app|geo-data)\.js(?:\?|$)/.test(src)) {
        urls.push(src);
      }
    });
    Array.from(document.images).slice(0, 8).forEach(function (image) {
      const src = image.getAttribute('src');
      if (src && src.indexOf('data:') !== 0) {
        urls.push(src);
      }
    });
    const unique = urls.filter(function (url, index, list) {
      return list.indexOf(url) === index;
    });
    if (!unique.length) {
      return;
    }
    navigator.serviceWorker.ready.then(function (registration) {
      if (registration.active) {
        registration.active.postMessage({ type: 'prewarm-runtime', urls: unique });
      }
    }).catch(function () {
      // 预热失败不影响页面。
    });
  }

  function registerServiceWorker() {
    if (!canUseServiceWorker()) {
      return;
    }
    try {
      navigator.serviceWorker.register('./sw.js').then(function () {
        requestRuntimePrewarm();
      }).catch(function () {
        // 离线增强为可选能力；注册失败不影响静态 App 的使用。
      });
    } catch (error) {
      // 浏览器禁用 SW 时静默降级。
    }
  }

  function scheduleServiceWorkerRegistration() {
    if (!canUseServiceWorker()) {
      return;
    }
    const start = function () {
      if ('requestIdleCallback' in window) {
        window.requestIdleCallback(function () {
          registerServiceWorker();
        }, { timeout: 4000 });
      } else {
        window.setTimeout(registerServiceWorker, 1500);
      }
    };
    if (document.readyState === 'complete') {
      start();
    } else {
      window.addEventListener('load', start, { once: true });
    }
  }

  /* ------------------------------------------------------------------------
     12.5 v4 API 模式：服务端对象 -> 内部 state 映射层
     ------------------------------------------------------------------------
     仅当服务端注入 window.__GBA_API_MODE__ / bootstrap.js / api-client.js 时启用。
     演示模式所有原逻辑保持不变；这里只负责把契约 §7 的 Bootstrap 映射成 app 既有的
     内部数据结构，让所有渲染函数复用，不复制 UI。
  */

  function hasApiRole(role) {
    if (!API_MODE) {
      return false;
    }
    const roles = Array.isArray(state.serverRoles) ? state.serverRoles : [];
    return roles.indexOf(role) >= 0;
  }

  function apiToneFor(seed) {
    const tones = ['ochre', 'jade', 'moss', 'dusk', 'ink', 'clay'];
    const text = String(seed || '湾区');
    let hash = 0;
    for (let index = 0; index < text.length; index += 1) {
      hash = (hash * 31 + text.charCodeAt(index)) % 100000;
    }
    return tones[hash % tones.length];
  }

  function apiTime(value) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    const parsed = validTimestamp(value);
    return parsed || Date.now();
  }

  function apiRegionOf(code) {
    const value = safeString(code);
    if (!value) {
      return null;
    }
    const upper = value.toUpperCase();
    return regions.find(function (region) {
      return region.id === value || region.name === value || String(region.en || '').toUpperCase() === upper;
    }) || null;
  }

  function apiMediaList(raw) {
    if (!raw || typeof raw !== 'object') {
      return [];
    }
    const ids = Array.isArray(raw.mediaIds) ? raw.mediaIds : (Array.isArray(raw.media) ? raw.media : []);
    return ids.filter(function (item) {
      return typeof item === 'string' && item;
    });
  }

  function apiFirstMedia(raw) {
    const list = apiMediaList(raw);
    return list.length ? list[0] : '';
  }

  function apiUserToAccount(raw) {
    if (!raw || !raw.id) {
      return null;
    }
    const roles = Array.isArray(raw.roles) ? raw.roles : [];
    const region = apiRegionOf(raw.regionCode);
    return normalizeAccount({
      id: raw.id,
      provider: raw.phoneMasked ? 'phone' : 'demo',
      providerId: '',
      nickname: raw.nickname || '湾区手作人',
      avatar: raw.nickname || '湾',
      avatarTone: apiToneFor(raw.nickname || raw.id),
      phone: '',
      maskedPhone: raw.phoneMasked || '',
      bio: raw.bio || '',
      regionId: region ? region.id : '',
      isCreator: Boolean(raw.isCreator || roles.indexOf('creator') >= 0),
      isDemo: !raw.phoneMasked,
      verificationStatus: raw.isVerified ? 'verified' : 'unverified',
      realName: raw.realName || '',
      roles: roles,
      createdAt: apiTime(raw.createdAt)
    });
  }

  function apiPostToInternal(raw, extra) {
    if (!raw || !raw.id) {
      return null;
    }
    const opts = extra || {};
    const author = raw.author && typeof raw.author === 'object' ? raw.author : {};
    const region = apiRegionOf(author.regionCode || raw.regionCode);
    const post = normalizeUserPost({
      id: raw.id,
      authorId: author.id || raw.authorId || '',
      nickname: author.nickname || raw.nickname || '湾区手作人',
      avatar: author.nickname || raw.nickname || '湾',
      avatarTone: apiToneFor(author.nickname || author.id || raw.id),
      isCreator: Boolean(author.isCreator),
      status: raw.status || opts.status || 'approved',
      aiStatus: opts.aiStatus || raw.aiStatus || 'passed',
      aiHits: opts.aiHits || raw.aiHits || [],
      reviewNote: raw.reviewNote || opts.reviewNote || '',
      location: region ? region.name + ' · 手作现场' : '湾区 · 手作现场',
      createdAt: apiTime(raw.createdAt),
      topic: raw.topic || '#新手上路',
      content: raw.content || '',
      image: apiFirstMedia(raw),
      emoji: '🧵',
      imageTone: 'jade',
      imageCaption: '社区手作记录',
      likes: Math.max(0, Number(raw.likeCount) || 0)
    });
    if (post && opts.reviewId) {
      post.__reviewId = opts.reviewId;
    }
    return post;
  }

  function apiCommentToInternal(raw, extra) {
    if (!raw || !raw.id) {
      return null;
    }
    const opts = extra || {};
    const author = raw.author && typeof raw.author === 'object' ? raw.author : {};
    const comment = normalizeComment({
      id: raw.id,
      postId: raw.postId || opts.postId || '',
      authorId: author.id || raw.authorId || '',
      nickname: author.nickname || raw.nickname || '湾区同好',
      avatar: author.nickname || raw.nickname || '湾',
      avatarTone: apiToneFor(author.nickname || author.id || raw.id),
      content: raw.content || '',
      status: raw.status || opts.status || 'pending',
      aiStatus: opts.aiStatus || raw.aiStatus || 'passed',
      aiHits: opts.aiHits || raw.aiHits || [],
      reviewNote: raw.reviewNote || opts.reviewNote || '',
      createdAt: apiTime(raw.createdAt)
    });
    if (comment && opts.reviewId) {
      comment.__reviewId = opts.reviewId;
    }
    return comment;
  }

  function apiWorkToInternal(raw, extra) {
    if (!raw || !raw.id) {
      return null;
    }
    const opts = extra || {};
    const author = raw.author && typeof raw.author === 'object' ? raw.author : {};
    const region = apiRegionOf(raw.regionCode || author.regionCode);
    const work = normalizeWork({
      id: raw.id,
      authorId: author.id || raw.authorId || '',
      authorName: author.nickname || raw.authorName || '湾区创作者',
      name: raw.name,
      regionId: region ? region.id : '',
      region: region ? region.name : '',
      intro: raw.intro || '',
      status: raw.status || opts.status || 'pending',
      aiStatus: opts.aiStatus || raw.aiStatus || 'passed',
      aiHits: opts.aiHits || raw.aiHits || [],
      reviewNote: raw.reviewNote || opts.reviewNote || '',
      createdAt: apiTime(raw.createdAt),
      image: apiFirstMedia(raw)
    });
    if (work && opts.reviewId) {
      work.__reviewId = opts.reviewId;
    }
    return work;
  }

  function apiWorkToLatest(raw) {
    if (!raw || !raw.id) {
      return null;
    }
    const author = raw.author && typeof raw.author === 'object' ? raw.author : {};
    const region = apiRegionOf(raw.regionCode);
    return {
      id: raw.id,
      title: raw.name || '手作作品',
      creator: author.nickname || '湾区创作者',
      region: region ? region.name : '',
      tag: '非遗创作',
      emoji: '✦',
      tone: 'jade',
      intro: raw.intro || '',
      image: apiFirstMedia(raw),
      imageCaption: ''
    };
  }

  function apiApplicationToInternal(raw, extra) {
    if (!raw || !raw.id) {
      return null;
    }
    const opts = extra || {};
    const applicant = raw.user && typeof raw.user === 'object' ? raw.user : {};
    const region = apiRegionOf(raw.regionCode || applicant.regionCode);
    const categoryName = safeString(raw.category || raw.categoryName);
    const category = creatorCategories.find(function (item) {
      return item.id === raw.category || item.name === categoryName;
    });
    const application = normalizeCreatorApplication({
      id: raw.id,
      userId: applicant.id || raw.userId || '',
      creatorName: raw.creatorName || applicant.nickname || '',
      regionId: region ? region.id : '',
      region: region ? region.name : '',
      categoryId: category ? category.id : safeString(raw.category),
      categoryName: category ? category.name : (categoryName || '非遗创作'),
      bio: raw.bio || '',
      plan: raw.plan || '',
      portfolioImage: apiFirstMedia(raw),
      status: raw.status || opts.status || 'pending',
      aiStatus: opts.aiStatus || raw.aiStatus || 'passed',
      aiHits: opts.aiHits || raw.aiHits || [],
      reviewNote: raw.reviewNote || opts.reviewNote || '',
      submittedAt: apiTime(raw.createdAt || raw.submittedAt),
      reviewedAt: raw.reviewedAt ? apiTime(raw.reviewedAt) : null
    });
    if (application && opts.reviewId) {
      application.__reviewId = opts.reviewId;
    }
    return application;
  }

  function apiSessionToInternal(raw) {
    if (!raw || !raw.id) {
      return null;
    }
    const date = safeString(raw.date);
    const time = /^\d{2}:\d{2}$/.test(String(raw.time || '')) ? String(raw.time) : '14:00';
    let weekday = '';
    let label = safeString(raw.label);
    if (date.length === 10) {
      const parsed = Date.parse(date + 'T12:00:00');
      if (!Number.isNaN(parsed)) {
        weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(parsed).getDay()];
      }
      if (!label) {
        label = Number(date.slice(5, 7)) + '月' + Number(date.slice(8, 10)) + '日';
      }
    }
    if (!label) {
      label = '待定场次';
    }
    return {
      id: raw.id,
      date: date,
      time: time,
      label: label,
      weekday: weekday,
      display: label + (weekday ? ' ' + weekday : '') + ' ' + time,
      status: raw.status === 'closed' ? 'closed' : 'open',
      capacity: Math.max(0, Number(raw.capacity) || 0),
      booked: Math.max(0, Number(raw.booked) || 0),
      remaining: Math.max(0, Number(raw.remaining) || 0)
    };
  }

  function apiBookingToInternal(raw, userId) {
    if (!raw || !raw.id) {
      return null;
    }
    return {
      id: raw.id,
      experienceId: raw.experienceId || '',
      userId: userId || '',
      quantity: Math.max(1, Math.min(6, Math.round(Number(raw.quantity) || 1))),
      sessionId: raw.sessionId || '',
      sessionDate: safeString(raw.sessionDate),
      sessionTime: safeString(raw.sessionTime),
      sessionLabel: safeString(raw.sessionLabel) || safeString(raw.experienceTitle),
      contactName: safeString(raw.contactName, '湾区访客'),
      contactPhone: safeString(raw.contactPhone),
      note: safeString(raw.note),
      status: raw.status === 'cancelled' ? 'cancelled' : 'confirmed',
      createdAt: apiTime(raw.createdAt)
    };
  }

  function apiOrderToInternal(raw, userId) {
    if (!raw || !raw.id) {
      return null;
    }
    const items = (Array.isArray(raw.items) ? raw.items : []).map(function (item) {
      const snapshot = item && item.product && typeof item.product === 'object' ? item.product : null;
      const productId = safeString((item && item.productId) || (snapshot && snapshot.id));
      const localProduct = productId ? getProduct(productId) : null;
      return {
        productId: productId,
        name: safeString(item && item.name, (snapshot && snapshot.name) || (localProduct && localProduct.name) || '材料包'),
        price: Math.max(0, Number(item && item.priceCents) || 0) / 100,
        quantity: Math.max(1, Math.round(Number(item && item.quantity) || 1)),
        image: (snapshot && snapshot.imageUrl) || (localProduct && localProduct.image) || '',
        traceCode: safeString(item && item.traceCode)
      };
    }).filter(function (item) {
      return Boolean(item.productId);
    });
    const address = raw.address && typeof raw.address === 'object' ? raw.address : {};
    return {
      id: raw.id,
      userId: userId || '',
      items: items,
      total: Math.max(0, Number(raw.totalCents) || 0) / 100,
      status: ORDER_STATUSES.indexOf(raw.status) >= 0 ? raw.status : 'pending_payment',
      paymentMethod: safeString(raw.paymentMethod),
      address: {
        name: safeString(address.name, '湾区访客'),
        phone: safeString(address.phone),
        detail: safeString(address.detail)
      },
      note: safeString(raw.note),
      createdAt: apiTime(raw.createdAt),
      paidAt: raw.paidAt ? apiTime(raw.paidAt) : 0,
      shippedAt: raw.shippedAt ? apiTime(raw.shippedAt) : 0,
      completedAt: raw.completedAt ? apiTime(raw.completedAt) : 0,
      cancelledAt: 0,
      afterSaleAt: 0,
      refundedAt: 0
    };
  }

  function apiReportToInternal(raw) {
    if (!raw || !raw.id) {
      return null;
    }
    const reporter = raw.reporter && typeof raw.reporter === 'object' ? raw.reporter : {};
    return {
      id: raw.id,
      reporterName: reporter.nickname || raw.reporterName || '',
      targetType: safeString(raw.targetType),
      targetId: safeString(raw.targetId),
      reason: safeString(raw.reason),
      detail: safeString(raw.detail),
      status: safeString(raw.status, 'open'),
      createdAt: apiTime(raw.createdAt)
    };
  }

  function applyApiProducts(list) {
    if (!Array.isArray(list)) {
      return;
    }
    list.forEach(function (raw) {
      if (!raw || !raw.id) {
        return;
      }
      const price = Number(raw.priceCents) >= 0 ? Number(raw.priceCents) / 100 : null;
      const existing = products.find(function (item) {
        return item.id === raw.id;
      });
      if (existing) {
        if (price !== null) {
          existing.price = price;
        }
        if (raw.name) {
          existing.name = raw.name;
        }
        if (raw.description) {
          existing.description = raw.description;
        }
        if (raw.difficulty) {
          existing.difficulty = raw.difficulty;
        }
        if (raw.rating !== undefined) {
          existing.rating = raw.rating;
        }
        if (raw.sold !== undefined) {
          existing.sold = raw.sold;
        }
        if (raw.imageUrl) {
          existing.image = raw.imageUrl;
        }
        return;
      }
      products.push({
        id: raw.id,
        name: raw.name || '非遗材料包',
        description: raw.description || '',
        price: price !== null ? price : 0,
        difficulty: raw.difficulty || '入门',
        rating: raw.rating !== undefined ? raw.rating : 4.8,
        sold: raw.sold || 0,
        image: raw.imageUrl || '',
        category: '材料包',
        tone: 'jade',
        emoji: '🧶',
        duration: '约 2 小时',
        searchKeyword: raw.name || '',
        materials: [],
        includes: []
      });
    });
  }

  function applyApiExperiences(list) {
    if (!Array.isArray(list)) {
      return;
    }
    list.forEach(function (raw) {
      if (!raw || !raw.id) {
        return;
      }
      const sessions = (Array.isArray(raw.sessions) ? raw.sessions : []).map(apiSessionToInternal).filter(Boolean);
      const openSessions = sessions.filter(function (session) {
        return session.status !== 'closed';
      });
      const remaining = openSessions.reduce(function (sum, session) {
        return sum + session.remaining;
      }, 0);
      const first = openSessions[0] || null;
      const region = apiRegionOf(raw.regionCode);
      const price = Number(raw.priceCents) >= 0 ? Number(raw.priceCents) / 100 : null;
      const existing = experiences.find(function (item) {
        return item.id === raw.id;
      });
      if (existing) {
        existing.__apiSessions = openSessions;
        existing.__apiRemaining = remaining;
        if (price !== null) {
          existing.price = price;
        }
        if (raw.title) {
          existing.title = raw.title;
        }
        if (raw.intro) {
          existing.description = raw.intro;
        }
        if (raw.imageUrl) {
          existing.image = raw.imageUrl;
        }
        if (raw.durationMinutes) {
          existing.durationMinutes = Number(raw.durationMinutes);
        }
        if (region) {
          existing.regionId = region.id;
          existing.region = region.name;
        }
        if (first) {
          existing.nextSession = first.label + ' ' + first.weekday;
        }
        return;
      }
      experiences.push({
        id: raw.id,
        title: raw.title || '非遗体验',
        subtitle: '',
        category: '体验',
        regionId: region ? region.id : '',
        region: region ? region.name : '',
        image: raw.imageUrl || '',
        price: price !== null ? price : 0,
        duration: '约 2 小时',
        durationMinutes: Number(raw.durationMinutes) || 120,
        rating: 4.8,
        reviewCount: 0,
        nextSession: first ? first.label + ' ' + first.weekday : '待排期',
        capacity: 0,
        remaining: remaining,
        host: '',
        hostRole: '',
        address: '',
        description: raw.intro || '',
        highlights: [],
        includes: [],
        notice: '预约名额由服务端锁定。',
        creatorId: '',
        geo: null,
        interestTags: [],
        __apiSessions: openSessions,
        __apiRemaining: remaining
      });
    });
  }

  function applyApiCart(cart) {
    const items = cart && Array.isArray(cart.items) ? cart.items : [];
    state.cart = items.map(function (item) {
      const snapshot = item && item.product && typeof item.product === 'object' ? item.product : null;
      const productId = safeString((item && item.productId) || (snapshot && snapshot.id));
      return {
        productId: productId,
        quantity: Math.max(1, Math.min(99, Math.round(Number(item && item.quantity) || 1)))
      };
    }).filter(function (item) {
      return item.productId && getProduct(item.productId);
    });
    const computedCount = state.cart.reduce(function (sum, item) {
      return sum + item.quantity;
    }, 0);
    state.serverCart = {
      totalCents: cart && Number(cart.totalCents) >= 0 ? Number(cart.totalCents) : 0,
      count: cart && Number(cart.count) >= 0 ? Number(cart.count) : computedCount
    };
    refreshCartBadges();
    if (state.sheetOpen) {
      refreshCartSheet();
    }
  }

  function applyApiOrders(list) {
    const me = getCurrentUser();
    const userId = me ? me.id : '';
    state.orders = (Array.isArray(list) ? list : []).map(function (raw) {
      return apiOrderToInternal(raw, userId);
    }).filter(Boolean);
  }

  function applyApiBookings(list) {
    const me = getCurrentUser();
    const userId = me ? me.id : '';
    state.bookings = (Array.isArray(list) ? list : []).map(function (raw) {
      return apiBookingToInternal(raw, userId);
    }).filter(Boolean);
  }

  function apiQueueKey(type) {
    if (type === 'post') {
      return 'posts';
    }
    if (type === 'comment') {
      return 'comments';
    }
    if (type === 'creator' || type === 'creator_application') {
      return 'creators';
    }
    return 'works';
  }

  function apiQueueEntryFromReview(review) {
    if (!review || !review.id) {
      return null;
    }
    const type = safeString(review.targetType || review.type || 'post');
    const target = review.target && typeof review.target === 'object' ? review.target : {};
    const merged = Object.assign({}, target, {
      id: target.id || review.targetId,
      createdAt: target.createdAt || review.createdAt
    });
    const extra = {
      status: 'pending',
      aiStatus: review.aiStatus || target.aiStatus || 'passed',
      aiHits: Array.isArray(review.aiHits) ? review.aiHits : (Array.isArray(target.aiHits) ? target.aiHits : []),
      reviewId: review.id
    };
    let item = null;
    if (type === 'post') {
      item = apiPostToInternal(merged, extra);
    } else if (type === 'comment') {
      item = apiCommentToInternal(merged, extra);
    } else if (type === 'work') {
      item = apiWorkToInternal(merged, extra);
    } else {
      item = apiApplicationToInternal(merged, extra);
    }
    if (!item) {
      return null;
    }
    item.__reviewId = review.id;
    return { key: apiQueueKey(type), item: item };
  }

  function applyApiReviews(list) {
    state.apiQueue = { works: [], posts: [], comments: [], creators: [] };
    (Array.isArray(list) ? list : []).forEach(function (review) {
      const entry = apiQueueEntryFromReview(review);
      if (!entry) {
        return;
      }
      state.apiQueue[entry.key].push(entry.item);
    });
  }

  function rebuildApiPosts() {
    const byId = new Map();
    (state.apiMyPosts || []).forEach(function (post) {
      byId.set(post.id, post);
    });
    (state.apiFeed || []).forEach(function (post) {
      if (!byId.has(post.id)) {
        byId.set(post.id, post);
      }
    });
    state.userPosts = Array.from(byId.values()).sort(function (a, b) {
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function rebuildApiComments() {
    const byId = new Map();
    (state.apiMyComments || []).forEach(function (comment) {
      byId.set(comment.id, comment);
    });
    (state.apiFeedComments || []).forEach(function (comment) {
      if (!byId.has(comment.id)) {
        byId.set(comment.id, comment);
      }
    });
    state.comments = Array.from(byId.values());
  }

  function rebuildApiWorks() {
    const byId = new Map();
    (state.apiMyWorks || []).forEach(function (work) {
      byId.set(work.id, work);
    });
    (state.apiPublicWorks || []).forEach(function (work) {
      if (!byId.has(work.id)) {
        byId.set(work.id, work);
      }
    });
    state.works = Array.from(byId.values()).sort(function (a, b) {
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  function applyApiBootstrap(bootstrap) {
    const data = bootstrap && typeof bootstrap === 'object' ? bootstrap : {};
    state.apiMeta = {
      version: safeString(data.version),
      serverTime: safeString(data.serverTime),
      catalogVersion: safeString(data.catalogVersion)
    };
    state.serverRoles = [];
    state.apiQueue = { works: [], posts: [], comments: [], creators: [] };
    state.apiReports = [];
    state.apiStats = data.stats && typeof data.stats === 'object' ? data.stats : null;
    // v4.3：公网演示配置（demo=true 时切换 UI；缺失/取不到时按普通模式降级）
    state.publicConfig = data.publicConfig && typeof data.publicConfig === 'object' ? data.publicConfig : null;
    state.apiMyPosts = [];
    state.apiFeed = [];
    state.apiMyComments = [];
    state.apiFeedComments = [];
    state.apiMyWorks = [];
    state.apiPublicWorks = [];
    state.serverCart = null;

    applyApiProducts(Array.isArray(data.products) ? data.products : []);
    applyApiExperiences(Array.isArray(data.experiences) ? data.experiences : []);

    const me = data.user ? apiUserToAccount(data.user) : null;
    if (me) {
      state.serverRoles = Array.isArray(data.user.roles) ? data.user.roles.slice() : [];
      state.accounts = [me];
      state.sessionAccountId = me.id;
      state.likedPosts = new Set(Array.isArray(data.likes) ? data.likes.filter(function (id) {
        return typeof id === 'string' && id;
      }) : []);
      state.likedMap = Object.create(null);
      state.likedMap[me.id] = Array.from(state.likedPosts);
    } else {
      state.accounts = [];
      state.sessionAccountId = '';
      state.likedPosts = new Set();
      state.likedMap = Object.create(null);
    }

    state.apiMyPosts = (Array.isArray(data.myPosts) ? data.myPosts : []).map(function (raw) {
      return apiPostToInternal(raw);
    }).filter(Boolean);
    state.apiFeed = (Array.isArray(data.feed) ? data.feed : []).map(function (raw) {
      return apiPostToInternal(raw, { status: 'approved' });
    }).filter(Boolean);
    rebuildApiPosts();

    state.apiMyComments = (Array.isArray(data.myComments) ? data.myComments : []).map(function (raw) {
      return apiCommentToInternal(raw);
    }).filter(Boolean);
    state.apiFeedComments = (Array.isArray(data.comments) ? data.comments : []).map(function (raw) {
      return apiCommentToInternal(raw, { status: 'approved' });
    }).filter(Boolean);
    rebuildApiComments();

    state.apiMyWorks = (Array.isArray(data.myWorks) ? data.myWorks : []).map(function (raw) {
      return apiWorkToInternal(raw);
    }).filter(Boolean);
    state.apiPublicWorks = (Array.isArray(data.works) ? data.works : []).map(function (raw) {
      return apiWorkToInternal(raw, { status: 'approved' });
    }).filter(Boolean);
    rebuildApiWorks();

    // 首页「最新作品」：API 模式以服务端 works 为准（服务端种子来自 data.js）。
    latestWorks.length = 0;
    (Array.isArray(data.works) ? data.works : []).slice(0, 12).forEach(function (raw) {
      const latest = apiWorkToLatest(raw);
      if (latest) {
        latestWorks.push(latest);
      }
    });

    state.creatorApplications = data.creatorApplication
      ? [apiApplicationToInternal(data.creatorApplication)].filter(Boolean)
      : [];

    applyApiCart(data.cart);
    applyApiOrders(data.orders);
    applyApiBookings(data.bookings);
    applyApiReviews(data.reviews);
    state.apiReports = (Array.isArray(data.reports) ? data.reports : []).map(apiReportToInternal).filter(Boolean);
    // v4.1 B1：收藏状态（服务端权威；旧服务端无该字段时按空收藏处理）
    state.favorites = normalizeFavorites(data.favorites);

    // 审核台仍需「我的」页 5 连点入口解锁；服务端角色只用于展示与入口放行。
    // 这里不重置 state.auditUnlocked：跨上下文同步时已解锁的审核台不应被清掉。
  }

  // API 模式：路由切换时静默拉取 GET /bootstrap，刷新服务端事实后重渲染当前页。
  // 用于「管理员在另一上下文审核通过后，用户端导航即看到最新状态」（E2E C3/C4/C5）。
  // 失败静默：断网时保留上一份 bootstrap 缓存，由具体操作 toast 报错（C10）。
  function apiSyncServerState() {
    if (!API_MODE || state.apiSyncing) {
      return;
    }
    state.apiSyncing = true;
    const startedRoute = state.route;
    api.get('/bootstrap').then(function (bootstrap) {
      if (!bootstrap || typeof bootstrap !== 'object') {
        return;
      }
      applyApiBootstrap(bootstrap);
      if (state.route !== startedRoute) {
        return;
      }
      if (state.route === 'profile') {
        renderProfile();
      } else if (state.route === 'creator') {
        renderCreatorCenter();
      } else if (state.route === 'community') {
        renderCommunityFeed();
      } else if (state.route === 'mall') {
        renderMall();
      } else if (state.route === 'home') {
        renderExperiences();
        renderLatestWorks();
        if (typeof buildFallbackMap === 'function') {
          buildFallbackMap();
        }
      } else if (state.route === 'audit') {
        renderAudit();
      } else if (state.route === 'login') {
        renderLoginPage();
      }
    }).catch(function () {
      // 静默：跨上下文同步失败不打断当前页面。
    }).then(function () {
      state.apiSyncing = false;
    });
  }

  function legalLinksHTML() {
    return (
      '<div class="legal-links">' +
        '<a class="footer-link" href="./legal/privacy.html" target="_blank" rel="noopener">隐私政策</a>' +
        '<a class="footer-link" href="./legal/terms.html" target="_blank" rel="noopener">用户协议</a>' +
        '<a class="footer-link" href="./legal/community.html" target="_blank" rel="noopener">社区规范</a>' +
      '</div>'
    );
  }
  /* ------------------------------------------------------------------------
     12.6 v4 API 模式：数据操作与统一错误处理（A）
     ------------------------------------------------------------------------
     全部只在 API_MODE 时被调用；演示模式不会进入这里。写操作失败一律 toast，
     不白屏；发帖/评论/作品/申请失败时保留草稿（不关闭 sheet、不清理表单）。
  */

  function apiHandleError(error, fallback, warm) {
    if (error && error.__notified) {
      // GBA_API.onError 已经统一 toast 过，避免重复提示。
      return;
    }
    showToast((error && error.message) || fallback || '操作失败，请稍后重试。', { warm: warm !== false });
  }

  function apiUploadImageDataUrl(dataUrl, purpose) {
    if (!dataUrl) {
      return Promise.resolve('');
    }
    return api.uploadImage(dataUrl, purpose).then(function (result) {
      return result && result.url ? result.url : '';
    });
  }

  function apiSendLoginCode(phone) {
    state.otpPhone = phone;
    showToast('正在发送验证码…');
    api.sendSms(phone).then(function (result) {
      state.otpUntil = Date.now() + OTP_COOLDOWN * 1000;
      startOtpCountdown();
      if (result && result.devCode) {
        showToast('验证码（开发环境）：' + result.devCode, { duration: 8000 });
      } else {
        showToast('验证码已发送，请查收短信。', { duration: 4000 });
      }
    }).catch(function (error) {
      updateOtpButton();
      if (error && error.code === 'RATE_LIMITED') {
        showToast('请求过于频繁，请稍后再试。', { warm: true });
        return;
      }
      apiHandleError(error, '验证码发送失败，请稍后重试。');
    });
  }

  function apiSubmitLoginCode(phone, code) {
    if (state.loginCompleting) {
      return;
    }
    state.loginCompleting = true;
    showToast('正在登录…');
    api.loginBySms(phone, code).then(function () {
      showToast('登录成功，正在刷新…');
      window.setTimeout(function () {
        window.location.reload();
      }, 150);
    }).catch(function (error) {
      state.loginCompleting = false;
      if (error && (error.code === 'AUTH_INVALID' || error.status === 401)) {
        showToast('验证码不正确或已失效，请重新获取。', { warm: true });
        return;
      }
      if (error && error.code === 'RATE_LIMITED') {
        showToast('尝试次数过多，请稍后再试。', { warm: true });
        return;
      }
      apiHandleError(error, '登录失败，请稍后重试。');
    });
  }

  function apiDevLogin(payload, label) {
    showToast('正在通过' + label + '通道登录…');
    api.post('/auth/dev/login', payload, { retry: false }).then(function () {
      showToast('登录成功，正在刷新…');
      window.setTimeout(function () {
        window.location.reload();
      }, 150);
    }).catch(function (error) {
      if (error && (error.code === 'NOT_CONFIGURED' || error.status === 404 || error.status === 501)) {
        showToast('服务端未开启演示登录（GBA_ALLOW_DEV_LOGIN=0）。', { warm: true });
        return;
      }
      apiHandleError(error, '演示登录失败，请稍后重试。');
    });
  }

  function apiLogoutAndReload() {
    function done() {
      showToast('已退出登录。');
      window.setTimeout(function () {
        window.location.reload();
      }, 150);
    }
    api.logout().then(done, done);
  }

  function updateLikeButtonUi(post, button, nowLiked) {
    if (!button) {
      return;
    }
    const likes = getPostLikes(post);
    const countElement = button.querySelector('.like-count');
    button.classList.toggle('is-liked', nowLiked);
    button.setAttribute('aria-pressed', String(nowLiked));
    button.setAttribute('aria-label', (nowLiked ? '取消点赞' : '点赞') + '，当前 ' + likes + ' 个赞');
    if (countElement) {
      countElement.textContent = String(likes);
    }
    button.classList.remove('pop');
    // 重新触发一次心跳动画。
    void button.offsetWidth;
    button.classList.add('pop');
  }

  function apiToggleLike(post, button) {
    if (!post || !post.id) {
      return;
    }
    const nowLiked = !state.likedPosts.has(post.id);
    const previousLikes = Math.max(0, Number(post.likes) || 0);
    // 乐观更新：接口返回 204，计数以本地为准，失败回滚。
    if (nowLiked) {
      state.likedPosts.add(post.id);
    } else {
      state.likedPosts.delete(post.id);
    }
    post.likes = Math.max(0, previousLikes + (nowLiked ? 1 : -1));
    document.querySelectorAll('[data-like-post="' + post.id + '"]').forEach(function (element) {
      updateLikeButtonUi(post, element, nowLiked);
    });
    if (button) {
      updateLikeButtonUi(post, button, nowLiked);
    }
    const request = nowLiked
      ? api.post('/posts/' + encodeURIComponent(post.id) + '/like', undefined)
      : api.del('/posts/' + encodeURIComponent(post.id) + '/like');
    request.catch(function (error) {
      if (nowLiked) {
        state.likedPosts.delete(post.id);
      } else {
        state.likedPosts.add(post.id);
      }
      post.likes = previousLikes;
      document.querySelectorAll('[data-like-post="' + post.id + '"]').forEach(function (element) {
        updateLikeButtonUi(post, element, !nowLiked);
      });
      apiHandleError(error, '点赞失败，请稍后重试。');
    });
  }

  function apiSubmitComment(post, content, input) {
    const submitButton = document.querySelector('#commentForm button[type="submit"]');
    if (submitButton) {
      submitButton.disabled = true;
    }
    api.post('/posts/' + encodeURIComponent(post.id) + '/comments', { content: content }).then(function (response) {
      const raw = response && response.comment ? response.comment : response;
      const comment = apiCommentToInternal(raw, { postId: post.id, status: 'pending' });
      if (comment) {
        state.apiMyComments = (state.apiMyComments || []).concat([comment]);
        rebuildApiComments();
      }
      if (input) {
        input.value = '';
      }
      const charCount = els.sheetBody.querySelector('#commentCharCount');
      if (charCount) {
        charCount.textContent = '0 / 300';
      }
      const commentsBox = els.sheetBody.querySelector('#postComments');
      if (commentsBox) {
        commentsBox.innerHTML = commentsListHTML(post);
      }
      refreshCommentCounts(post.id);
      showToast('评论已提交人工审核，通过后公开。');
    }).catch(function (error) {
      apiHandleError(error, '评论提交失败，请重试。');
    }).then(function () {
      if (submitButton) {
        submitButton.disabled = false;
      }
    });
  }

  function apiSubmitPost(content) {
    const submitButton = document.querySelector('#publishForm button[type="submit"]');
    if (submitButton) {
      submitButton.disabled = true;
    }
    showToast('正在提交…');
    apiUploadImageDataUrl(state.pendingPostImage, 'post').then(function (mediaUrl) {
      return api.post('/posts', {
        content: content,
        topic: '#新手上路',
        mediaIds: mediaUrl ? [mediaUrl] : []
      });
    }).then(function (response) {
      const raw = response && response.post ? response.post : response;
      const post = apiPostToInternal(raw, { status: 'pending' });
      if (post) {
        state.apiMyPosts = [post].concat(state.apiMyPosts || []);
        rebuildApiPosts();
        state.communityFilter = 'all';
        renderCommunityFeed();
      }
      state.pendingPostImage = '';
      state.imageTokens.post += 1;
      closeSheet({ restoreFocus: false });
      renderAuditIfVisible();
      showToast('动态已提交审核，通过后公开。');
      window.setTimeout(function () {
        if (els.communityFeed) {
          scrollMainToElement(els.communityFeed, 10);
        }
      }, 260);
    }).catch(function (error) {
      // 失败保留草稿：sheet、正文与图片都保持原样。
      apiHandleError(error, '发布失败，请检查内容后重试。');
    }).then(function () {
      if (submitButton) {
        submitButton.disabled = false;
      }
    });
  }
  function apiSubmitWork(name, regionId, intro) {
    const region = getRegion(regionId);
    const submitButton = document.querySelector('#uploadWorkForm button[type="submit"]');
    if (submitButton) {
      submitButton.disabled = true;
    }
    showToast('正在提交作品…');
    apiUploadImageDataUrl(state.creatorImage, 'work').then(function (mediaUrl) {
      return api.post('/me/works', {
        name: name,
        regionCode: region ? region.id : regionId,
        intro: intro,
        mediaIds: mediaUrl ? [mediaUrl] : []
      });
    }).then(function (response) {
      const raw = response && response.work ? response.work : response;
      const work = apiWorkToInternal(raw, { status: 'pending' });
      if (work) {
        state.apiMyWorks = [work].concat(state.apiMyWorks || []);
        rebuildApiWorks();
      }
      state.creatorImage = '';
      state.imageTokens.work += 1;
      closeSheet({ restoreFocus: false });
      if (state.route === 'creator') {
        renderCreatorCenter();
      }
      renderAuditIfVisible();
      showToast('作品已提交，等待人工复核。');
      window.setTimeout(function () {
        const worksSection = els.creatorContent ? els.creatorContent.querySelector('[data-works-section]') : null;
        if (worksSection) {
          scrollMainToElement(worksSection, 10);
        }
      }, 100);
    }).catch(function (error) {
      if (error && error.code === 'FORBIDDEN') {
        showToast('当前账号不是认证创作者，服务端已拒绝上传。', { warm: true });
        return;
      }
      apiHandleError(error, '作品提交失败，请检查后重试。');
    }).then(function () {
      if (submitButton) {
        submitButton.disabled = false;
      }
    });
  }

  function apiSubmitCreatorApplication(fields) {
    const submitButton = document.querySelector('#creatorApplicationForm button[type="submit"]');
    if (submitButton) {
      submitButton.disabled = true;
    }
    showToast('正在提交认证申请…');
    apiUploadImageDataUrl(state.portfolioImage, 'portfolio').then(function (mediaUrl) {
      return api.post('/creator/applications', {
        creatorName: fields.creatorName,
        regionCode: fields.region ? fields.region.id : '',
        category: fields.category ? fields.category.id : '',
        bio: fields.bio,
        plan: fields.plan,
        portfolioMediaIds: mediaUrl ? [mediaUrl] : [],
        agreement: true
      });
    }).then(function (response) {
      const raw = response && (response.application || response.creatorApplication) || response;
      const application = apiApplicationToInternal(raw, { status: 'pending' });
      if (application) {
        state.creatorApplications = [application];
      }
      state.portfolioImage = '';
      state.imageTokens.portfolio += 1;
      renderCreatorCenter();
      renderAuditIfVisible();
      showToast('认证申请已提交，等待人工确认。');
      window.setTimeout(function () {
        const statusCard = document.querySelector('.application-status-card');
        if (statusCard) {
          scrollMainToElement(statusCard, 10);
        }
      }, 120);
    }).catch(function (error) {
      if (error && error.code === 'CONFLICT') {
        showToast('已有一份待审核的申请，请等待审核结果。', { warm: true });
        return;
      }
      if (error && error.code === 'FORBIDDEN') {
        showToast('服务端要求先完成实名认证。', { warm: true });
        return;
      }
      apiHandleError(error, '认证申请提交失败，请稍后重试。');
    }).then(function () {
      if (submitButton) {
        submitButton.disabled = false;
      }
    });
  }

  function apiSubmitVerification(fields) {
    showToast('正在提交实名认证…');
    api.post('/me/verification', {
      realName: fields.realName,
      idLast4: fields.idLast4,
      consent: true
    }).then(function () {
      return api.get('/me').then(function (response) {
        const raw = response && response.user ? response.user : response;
        const account = apiUserToAccount(raw);
        if (account) {
          state.accounts = [account];
          state.sessionAccountId = account.id;
          state.serverRoles = Array.isArray(raw.roles) ? raw.roles.slice() : state.serverRoles;
        }
        return account;
      }).catch(function () {
        return null;
      });
    }).then(function (account) {
      const user = getCurrentUser();
      if (user && user.verificationStatus !== 'verified') {
        // 服务端返回 202：核验结果未定时前端先展示「审核中」，刷新后以服务端为准。
        user.realName = fields.realName;
        user.verificationStatus = 'pending';
        user.verifiedAt = Date.now();
      }
      closeSheet({ restoreFocus: false });
      showToast(account && account.verificationStatus === 'verified'
        ? '实名认证已通过（演示核验）。'
        : '实名认证已提交，等待服务端核验。');
      if (state.route === 'profile') {
        renderProfile();
      }
      if (state.route === 'creator') {
        renderCreatorCenter();
      }
    }).catch(function (error) {
      apiHandleError(error, '实名认证提交失败，请稍后重试。');
    });
  }

  function apiSubmitProfileEdit(regionId, nickname, bio) {
    showToast('正在保存资料…');
    api.patch('/me/profile', { nickname: nickname, bio: bio, regionCode: regionId }).then(function (response) {
      if (response && response.user) {
        return response.user;
      }
      return api.get('/me').then(function (me) {
        return me && me.user ? me.user : me;
      });
    }).then(function (raw) {
      const account = apiUserToAccount(raw);
      if (account) {
        state.accounts = [account];
        state.sessionAccountId = account.id;
        state.serverRoles = Array.isArray(raw.roles) ? raw.roles.slice() : state.serverRoles;
      }
      const user = getCurrentUser();
      if (user) {
        state.userPosts.forEach(function (post) {
          if (post.authorId === user.id) {
            post.nickname = user.nickname;
            post.avatar = user.avatar;
          }
        });
        state.comments.forEach(function (comment) {
          if (comment.authorId === user.id) {
            comment.nickname = user.nickname;
            comment.avatar = user.avatar;
          }
        });
        state.works.forEach(function (work) {
          if (work.authorId === user.id) {
            work.authorName = user.nickname;
          }
        });
      }
      closeSheet();
      renderProfile();
      showToast('资料已保存。');
    }).catch(function (error) {
      apiHandleError(error, '资料保存失败，请稍后重试。');
    });
  }
  function apiCartAdd(product, quantity) {
    const existing = state.cart.find(function (item) {
      return item.productId === product.id;
    });
    const next = Math.max(1, Math.min(99,
      (existing ? existing.quantity : 0) + Math.max(1, Math.round(Number(quantity) || 1))));
    api.request('PUT', '/cart/items/' + encodeURIComponent(product.id), { quantity: next }).then(function (cart) {
      applyApiCart(cart);
      showToast('已加入采购车：' + product.name);
    }).catch(function (error) {
      apiHandleError(error, '加入采购车失败，请稍后重试。');
    });
  }

  function apiCartSetQuantity(productId, quantity) {
    const next = Math.round(Number(quantity));
    if (!Number.isFinite(next) || next <= 0) {
      apiCartRemove(productId);
      return;
    }
    api.request('PUT', '/cart/items/' + encodeURIComponent(productId), {
      quantity: Math.min(99, next)
    }).then(function (cart) {
      applyApiCart(cart);
    }).catch(function (error) {
      apiHandleError(error, '修改数量失败，请稍后重试。');
    });
  }

  function apiCartRemove(productId) {
    api.del('/cart/items/' + encodeURIComponent(productId)).then(function (cart) {
      applyApiCart(cart);
    }).catch(function (error) {
      apiHandleError(error, '移除商品失败，请稍后重试。');
    });
  }

  function apiCartClear() {
    const items = state.cart.slice();
    if (!items.length) {
      return;
    }
    Promise.all(items.map(function (item) {
      return api.del('/cart/items/' + encodeURIComponent(item.productId)).catch(function () {
        return null;
      });
    })).then(function () {
      return api.get('/cart');
    }).then(function (cart) {
      applyApiCart(cart);
      showToast('采购车已清空。');
    }).catch(function (error) {
      apiHandleError(error, '清空采购车失败，请稍后重试。');
    });
  }

  function replaceApiOrder(order) {
    if (!order || !order.id) {
      return;
    }
    const exists = state.orders.some(function (item) {
      return item.id === order.id;
    });
    if (exists) {
      state.orders = state.orders.map(function (item) {
        return item.id === order.id ? order : item;
      });
    } else {
      state.orders.unshift(order);
    }
  }

  function apiRefreshOrders() {
    return api.get('/orders').then(function (response) {
      const list = Array.isArray(response) ? response : (response && (response.items || response.orders || response.data)) || [];
      applyApiOrders(list);
      return state.orders;
    });
  }

  function apiRefreshBookings() {
    return api.get('/me/bookings').then(function (response) {
      const list = Array.isArray(response) ? response : (response && (response.items || response.bookings || response.data)) || [];
      applyApiBookings(list);
      return state.bookings;
    });
  }

  function apiRefreshExperiences() {
    return api.get('/experiences').then(function (response) {
      const list = Array.isArray(response) ? response : (response && (response.items || response.experiences || response.data)) || [];
      applyApiExperiences(list);
      renderExperiences();
      return list;
    }).catch(function (error) {
      apiHandleError(error, '体验场次刷新失败。');
      return null;
    });
  }
  function apiCreateOrder(address, note) {
    const submitButton = document.querySelector('#checkoutForm button[type="submit"]');
    if (submitButton) {
      submitButton.disabled = true;
    }
    showToast('正在提交订单…');
    api.post('/orders', { address: address, note: note }).then(function (response) {
      const raw = response && response.order ? response.order : response;
      const me = getCurrentUser();
      const order = apiOrderToInternal(raw, me ? me.id : '');
      if (order) {
        replaceApiOrder(order);
      }
      state.cart = [];
      state.serverCart = { totalCents: 0, count: 0 };
      refreshCartBadges();
      closeSheet({ restoreFocus: false });
      showToast('订单已生成，请完成支付。');
      if (order) {
        window.setTimeout(function () {
          openPaymentSheet(order.id);
        }, 160);
      }
    }).catch(function (error) {
      if (error && error.code === 'CONFLICT') {
        showToast('购物车或商品状态已变化，请刷新后重试。', { warm: true });
        return;
      }
      apiHandleError(error, '订单生成失败，请重试。');
    }).then(function () {
      if (submitButton) {
        submitButton.disabled = false;
      }
    });
  }

  function apiPayOrder(order) {
    const checked = document.querySelector('input[name="paymentMethod"]:checked');
    const method = checked ? checked.value : 'wechat';
    const button = document.querySelector('[data-payment-confirm]');
    if (button) {
      button.disabled = true;
    }
    showToast('正在支付…');
    api.post('/orders/' + encodeURIComponent(order.id) + '/pay', { method: method }).then(function (response) {
      const raw = response && response.order ? response.order : response;
      const me = getCurrentUser();
      const updated = apiOrderToInternal(raw, me ? me.id : '');
      if (updated) {
        replaceApiOrder(updated);
      }
      return apiRefreshOrders().catch(function () {
        return null;
      });
    }).then(function () {
      closeSheet({ restoreFocus: false });
      renderOrdersContext();
      showToast('支付成功，订单已进入待发货。');
      window.setTimeout(function () {
        openOrderDetail(order.id);
      }, 180);
    }).catch(function (error) {
      if (error && error.code === 'STATE_INVALID') {
        showToast('订单状态已变化，请刷新后重试。', { warm: true });
        return;
      }
      if (error && error.code === 'NOT_CONFIGURED') {
        showToast('服务端未配置支付通道（仅开发/演示环境可用 mock 支付）。', { warm: true });
        return;
      }
      apiHandleError(error, '支付失败，请稍后重试。');
    }).then(function () {
      if (button) {
        button.disabled = false;
      }
    });
  }

  function apiOrderAction(order, action, message) {
    api.post('/orders/' + encodeURIComponent(order.id) + '/' + action).then(function () {
      return apiRefreshOrders().catch(function () {
        return null;
      });
    }).then(function () {
      renderOrdersContext();
      showToast(message);
    }).catch(function (error) {
      if (error && error.code === 'STATE_INVALID') {
        showToast('订单状态已变化，请刷新后重试。', { warm: true });
        return;
      }
      apiHandleError(error, '操作失败，请稍后重试。');
    });
  }

  function apiAdminOrderAction(order, action, message) {
    api.post('/admin/orders/' + encodeURIComponent(order.id) + '/' + action, {}).then(function () {
      return apiRefreshOrders().catch(function () {
        return null;
      });
    }).then(function () {
      renderOrdersContext();
      if (state.route === 'audit') {
        renderAudit();
      }
      showToast(message);
    }).catch(function (error) {
      if (error && error.code === 'FORBIDDEN') {
        showToast('当前账号没有运营权限。', { warm: true });
        return;
      }
      apiHandleError(error, '操作失败，请稍后重试。');
    });
  }

  function apiCreateBooking(payload, experience) {
    const submitButton = document.querySelector('#bookingForm button[type="submit"]');
    if (submitButton) {
      submitButton.disabled = true;
    }
    showToast('正在提交预约…');
    api.post('/bookings', payload).then(function (response) {
      const raw = response && response.booking ? response.booking : response;
      const me = getCurrentUser();
      const booking = apiBookingToInternal(raw, me ? me.id : '');
      closeSheet({ restoreFocus: false });
      if (booking) {
        state.bookings = [booking].concat(state.bookings.filter(function (item) {
          return item.id !== booking.id;
        }));
        showBookingSuccess(booking);
      } else {
        showToast('预约已提交，正在刷新场次…');
      }
      apiRefreshExperiences().catch(function () {
        return null;
      });
      apiRefreshBookings().catch(function () {
        return null;
      });
      renderProfile();
    }).catch(function (error) {
      if (error && error.code === 'CONFLICT') {
        const remaining = error.details && error.details.remaining !== undefined
          ? '（余 ' + error.details.remaining + ' 位）'
          : '';
        showToast('名额不足' + remaining + '，请选择其他场次。', { warm: true });
        apiRefreshExperiences().catch(function () {
          return null;
        });
        return;
      }
      apiHandleError(error, '预约失败，请稍后重试。');
    }).then(function () {
      if (submitButton) {
        submitButton.disabled = false;
      }
    });
  }

  function apiCancelBooking(bookingId) {
    api.del('/bookings/' + encodeURIComponent(bookingId)).then(function () {
      state.bookings = state.bookings.filter(function (item) {
        return item.id !== bookingId;
      });
      return apiRefreshBookings().catch(function () {
        return null;
      });
    }).then(function () {
      renderExperiences();
      renderProfile();
      showToast('预约已取消。');
      apiRefreshExperiences().catch(function () {
        return null;
      });
    }).catch(function (error) {
      if (error && error.code === 'STATE_INVALID') {
        showToast('预约状态已变化，请刷新后重试。', { warm: true });
        return;
      }
      apiHandleError(error, '取消预约失败，请稍后重试。');
    });
  }
  function apiRefreshAuditQueue() {
    if (!API_MODE) {
      return Promise.resolve(null);
    }
    if (state.auditFetching) {
      // 正在拉取时排队：等当前请求结束后再补一次，保证「页面打开后才新增」的待审任务不被漏掉。
      const pendingRequest = state.auditFetchPromise || Promise.resolve(null);
      return pendingRequest.then(function () {
        return apiRefreshAuditQueue();
      });
    }
    state.auditFetching = true;
    state.auditLastFetchAt = Date.now();
    const request = api.get('/admin/reviews?status=pending&limit=50').then(function (response) {
      const list = Array.isArray(response) ? response : (response && (response.items || response.reviews || response.data)) || [];
      applyApiReviews(list);
      return state.apiQueue;
    }).catch(function (error) {
      apiHandleError(error, '审核队列刷新失败，请稍后重试。');
      return null;
    });
    state.auditFetchPromise = request.then(function (result) {
      state.auditFetching = false;
      state.auditLastFetchAt = Date.now();
      return result;
    });
    return state.auditFetchPromise;
  }

  function apiApplyReviewResult(type, reviewId, approved, reason) {
    const key = apiQueueKey(type);
    const list = (state.apiQueue && state.apiQueue[key]) || [];
    let item = null;
    for (let index = 0; index < list.length; index += 1) {
      if (list[index].__reviewId === reviewId) {
        item = list[index];
        break;
      }
    }
    if (!item) {
      return;
    }
    item.status = approved ? 'approved' : 'rejected';
    item.reviewNote = approved ? '审核通过。' : (reason || '未通过审核。');
    if (!approved) {
      return;
    }
    // 通过后把目标内容并入本地公开数据；刷新页面时以服务端 bootstrap 为最终事实。
    if (type === 'post') {
      state.apiFeed = [item].concat(state.apiFeed || []);
      rebuildApiPosts();
      if (state.route === 'community') {
        renderCommunityFeed();
      }
    } else if (type === 'comment') {
      state.apiFeedComments = (state.apiFeedComments || []).concat([item]);
      rebuildApiComments();
      refreshCommentCounts(item.postId);
    } else if (type === 'work') {
      state.apiPublicWorks = [item].concat(state.apiPublicWorks || []);
      rebuildApiWorks();
    } else {
      const user = getCurrentUser();
      if (user && item.userId === user.id) {
        user.isCreator = true;
        state.creatorApplications = [item];
        if (state.route === 'creator') {
          renderCreatorCenter();
        }
      }
    }
  }

  function apiReviewDecision(type, id, approved, reason) {
    const key = apiQueueKey(type);
    const list = (state.apiQueue && state.apiQueue[key]) || [];
    const item = list.find(function (entry) {
      return entry.id === id;
    });
    if (!item || !item.__reviewId) {
      showToast('审核任务已变化，正在重新获取队列。', { warm: true });
      apiRefreshAuditQueue().then(function () {
        renderAudit();
      });
      return;
    }
    const reviewId = item.__reviewId;
    const request = approved
      ? api.post('/admin/reviews/' + encodeURIComponent(reviewId) + '/approve', {})
      : api.post('/admin/reviews/' + encodeURIComponent(reviewId) + '/reject', { reason: reason });
    request.then(function () {
      const label = type === 'creator'
        ? '创作者申请'
        : (type === 'post' ? '社区帖子' : (type === 'comment' ? '评论' : '作品'));
      showToast(approved
        ? '已通过该' + label + '，服务端已记录审计日志。'
        : '已驳回该' + label + '，理由已保存并展示给作者。',
        { warm: !approved });
      apiApplyReviewResult(type, reviewId, approved, reason);
      return apiRefreshAuditQueue();
    }).then(function () {
      renderAudit();
      renderProfile();
    }).catch(function (error) {
      if (error && error.code === 'FORBIDDEN') {
        showToast('当前账号没有审核权限（服务端 403）。', { warm: true });
        return;
      }
      if (error && error.code === 'STATE_INVALID') {
        showToast('该任务已被处理，正在刷新队列。', { warm: true });
        apiRefreshAuditQueue().then(function () {
          renderAudit();
        });
        return;
      }
      apiHandleError(error, '审核操作失败，请重试。');
    });
  }

  function apiResolveReport(reportId) {
    if (!reportId) {
      return;
    }
    api.post('/admin/reports/' + encodeURIComponent(reportId) + '/resolve', {
      resolution: '已核实并处置（运营台）'
    }).then(function () {
      state.apiReports = (state.apiReports || []).filter(function (report) {
        return report.id !== reportId;
      });
      renderAudit();
      showToast('举报已处置。');
    }).catch(function (error) {
      if (error && error.code === 'FORBIDDEN') {
        showToast('当前账号没有处置举报的权限。', { warm: true });
        return;
      }
      apiHandleError(error, '处置举报失败，请稍后重试。');
    });
  }

  function auditReportsHTML() {
    const reports = Array.isArray(state.apiReports) ? state.apiReports : [];
    let listMarkup = '';
    if (reports.length) {
      listMarkup = '<div class="audit-order-list">' + reports.map(function (report) {
        return (
          '<article class="audit-order">' +
            '<div>' +
              '<span class="order-number">' + escapeHTML(report.targetType + ' · ' + truncate(report.targetId, 18)) + '</span>' +
              '<span class="order-status order-status--warm">待处理</span>' +
            '</div>' +
            '<p>' + escapeHTML(report.reason) +
              (report.detail ? ' · ' + escapeHTML(truncate(report.detail, 48)) : '') + '</p>' +
            '<small>举报人 ' + escapeHTML(report.reporterName || '匿名') + ' · ' +
              escapeHTML(formatTimeAgo(report.createdAt) || '') + '</small>' +
            '<div class="audit-order-actions">' +
              '<button type="button" data-resolve-report="' + escapeAttr(report.id) + '">标记已处置</button>' +
            '</div>' +
          '</article>'
        );
      }).join('') + '</div>';
    } else {
      listMarkup = '<div class="audit-empty audit-empty--compact"><strong>暂无待处理举报</strong>' +
        '<p>用户从帖子详情或创作者档案提交举报后，会进入 GET /admin/reports 队列。</p></div>';
    }
    return (
      '<section class="audit-ops" aria-labelledby="auditReportsTitle">' +
        '<div class="audit-ops-head">' +
          '<div><span class="audit-badge"><i></i>举报队列</span><h2 id="auditReportsTitle">用户举报</h2></div>' +
          '<span class="audit-role">' + reports.length + ' 条待处理</span>' +
        '</div>' +
        listMarkup +
      '</section>'
    );
  }

  function openReportSheet(targetType, targetId) {
    if (!API_MODE) {
      return;
    }
    const user = getCurrentUser();
    if (!user) {
      openLoginForIntent(state.route, null);
      return;
    }
    if (!targetType || !targetId) {
      showToast('举报对象无效，请刷新后重试。', { warm: true });
      return;
    }
    const reasons = ['垃圾广告 / 引流', '不友善言论', '侵权 / 抄袭', '虚假信息', '其他'];
    openSheet({
      eyebrow: 'REPORT · 内容举报',
      title: '举报内容',
      body:
        '<form class="report-form" id="reportForm" novalidate>' +
          '<input type="hidden" id="reportTargetType" value="' + escapeAttr(targetType) + '">' +
          '<input type="hidden" id="reportTargetId" value="' + escapeAttr(targetId) + '">' +
          '<p class="confirm-copy">举报会进入运营审核队列；恶意举报会影响账号信用。</p>' +
          '<label class="form-field"><span>举报原因</span>' +
            '<select class="select-input" id="reportReason">' +
              reasons.map(function (reason) {
                return '<option value="' + escapeAttr(reason) + '">' + escapeHTML(reason) + '</option>';
              }).join('') +
            '</select></label>' +
          '<label class="form-field"><span>补充说明 <em class="optional">选填</em></span>' +
            '<textarea class="text-area text-area--small" id="reportDetail" maxlength="200" ' +
              'placeholder="简单说明问题所在，便于运营核实"></textarea></label>' +
          '<div class="confirm-actions">' +
            '<button class="btn-secondary" type="button" data-sheet-close>取消</button>' +
            '<button class="btn-primary" type="submit">' + icon('shield') + '提交举报</button>' +
          '</div>' +
        '</form>'
    });
  }

  function handleReportSubmit(event) {
    event.preventDefault();
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.id !== 'reportForm') {
      return;
    }
    const typeInput = form.querySelector('#reportTargetType');
    const idInput = form.querySelector('#reportTargetId');
    const reasonInput = form.querySelector('#reportReason');
    const detailInput = form.querySelector('#reportDetail');
    const targetType = typeInput ? typeInput.value : '';
    const targetId = idInput ? idInput.value : '';
    const reason = reasonInput ? reasonInput.value : '';
    const detail = detailInput ? detailInput.value.trim() : '';
    if (!targetType || !targetId) {
      showToast('举报对象无效，请刷新后重试。', { warm: true });
      return;
    }
    api.post('/reports', {
      targetType: targetType,
      targetId: targetId,
      reason: reason,
      detail: detail
    }).then(function () {
      closeSheet({ restoreFocus: false });
      showToast('举报已提交，运营会尽快处理。');
    }).catch(function (error) {
      apiHandleError(error, '举报提交失败，请稍后重试。');
    });
  }
  /* ========================================================================
     v4.1 B：收藏（B1）/ 大字模式与朗读（B2）/ 分享（B3）
     ======================================================================== */

  /* ---------- B1 收藏（服务端权威；演示模式本机持久化） ---------- */
  function emptyFavorites() {
    return { project: [], product: [], experience: [] };
  }

  function normalizeFavoriteList(value) {
    if (!Array.isArray(value)) {
      return [];
    }
    const seen = Object.create(null);
    return value.filter(function (item) {
      if (typeof item !== 'string' || !item || seen[item]) {
        return false;
      }
      seen[item] = true;
      return true;
    });
  }

  function normalizeFavorites(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    return {
      project: normalizeFavoriteList(source.projects || source.project),
      product: normalizeFavoriteList(source.products || source.product),
      experience: normalizeFavoriteList(source.experiences || source.experience)
    };
  }

  function favoritesToStorage() {
    return {
      projects: state.favorites.project.slice(),
      products: state.favorites.product.slice(),
      experiences: state.favorites.experience.slice()
    };
  }

  function loadFavorites() {
    if (API_MODE) {
      return;
    }
    state.favorites = normalizeFavorites(readJSON(STORAGE.favorites, null));
  }

  function saveFavorites() {
    if (API_MODE) {
      return;
    }
    writeJSON(STORAGE.favorites, favoritesToStorage());
  }

  function isFavorite(type, id) {
    const list = state.favorites && Array.isArray(state.favorites[type]) ? state.favorites[type] : [];
    return list.indexOf(id) >= 0;
  }

  function getFavoriteLabel(type, id) {
    if (type === 'project') {
      const found = getProject(id);
      return found ? projectDisplayName(found.project) : '非遗项目';
    }
    if (type === 'product') {
      const product = getProduct(id);
      return product ? product.name : '材料包';
    }
    if (type === 'experience') {
      const experience = getExperience(id);
      return experience ? experience.title : '体验';
    }
    return '内容';
  }

  function favoriteButtonHTML(type, id, label, extraClass) {
    if (!type || !id) {
      return '';
    }
    const active = isFavorite(type, id);
    const name = label || getFavoriteLabel(type, id);
    return '<button class="favorite-button' + (active ? ' is-active' : '') +
      (extraClass ? ' ' + extraClass : '') + '" type="button" ' +
      'data-favorite data-favorite-type="' + escapeAttr(type) + '" data-favorite-id="' + escapeAttr(id) + '" ' +
      'aria-pressed="' + String(active) + '" aria-label="' +
      (active ? '取消收藏' : '收藏') + escapeAttr(name) + '">' + icon('heart') + '</button>';
  }

  function refreshFavoriteButtons() {
    document.querySelectorAll('[data-favorite]').forEach(function (button) {
      const type = button.getAttribute('data-favorite-type');
      const id = button.getAttribute('data-favorite-id');
      const active = isFavorite(type, id);
      const name = getFavoriteLabel(type, id);
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute('aria-label', (active ? '取消收藏' : '收藏') + name);
    });
  }

  function applyFavoritesChange(type, id, active) {
    if (!state.favorites || !state.favorites[type]) {
      state.favorites = emptyFavorites();
    }
    const list = state.favorites[type].slice();
    const index = list.indexOf(id);
    if (active && index < 0) {
      list.push(id);
    }
    if (!active && index >= 0) {
      list.splice(index, 1);
    }
    state.favorites[type] = list;
    saveFavorites();
    refreshFavoriteButtons();
    if (state.route === 'profile') {
      renderProfile();
    }
  }

  function toggleFavorite(type, id, button) {
    if (!type || !id) {
      return;
    }
    if (!getCurrentUser()) {
      openLoginForIntent(state.route, {
        type: 'favorite',
        favoriteType: type,
        favoriteId: id
      });
      return;
    }
    const nextActive = !isFavorite(type, id);
    if (!API_MODE) {
      applyFavoritesChange(type, id, nextActive);
      showToast(nextActive ? '已收藏：' + getFavoriteLabel(type, id) : '已取消收藏。');
      return;
    }
    // API 模式：乐观更新，失败回滚；服务端是收藏状态的唯一事实来源。
    applyFavoritesChange(type, id, nextActive);
    const request = nextActive
      ? api.post('/favorites', { targetType: type, targetId: id })
      : api.del('/favorites/' + encodeURIComponent(type) + '/' + encodeURIComponent(id));
    request.then(function () {
      showToast(nextActive ? '已收藏：' + getFavoriteLabel(type, id) : '已取消收藏。');
    }).catch(function (error) {
      applyFavoritesChange(type, id, !nextActive);
      if (error && error.code === 'NOT_FOUND') {
        showToast('收藏接口尚未就绪，请稍后重试。', { warm: true });
        return;
      }
      if (error && error.code === 'AUTH_REQUIRED') {
        openLoginForIntent(state.route, { type: 'favorite', favoriteType: type, favoriteId: id });
        return;
      }
      apiHandleError(error, '收藏操作失败，请稍后重试。');
    });
  }

  function getFavoriteEntries(type) {
    const list = state.favorites && Array.isArray(state.favorites[type]) ? state.favorites[type] : [];
    return list.map(function (id) {
      if (type === 'project') {
        const found = getProject(id);
        return found ? {
          type: type,
          id: id,
          title: projectDisplayName(found.project),
          meta: found.region.name + ' · ' + found.project.category,
          openAttr: 'data-project-detail="' + escapeAttr(id) + '"'
        } : null;
      }
      if (type === 'product') {
        const product = getProduct(id);
        return product ? {
          type: type,
          id: id,
          title: product.name,
          meta: '材料包 · ¥' + priceText(product.price),
          openAttr: 'data-product-detail="' + escapeAttr(id) + '"'
        } : null;
      }
      const experience = getExperience(id);
      return experience ? {
        type: type,
        id: id,
        title: experience.title,
        meta: experience.region + ' · ' + experience.nextSession,
        openAttr: 'data-experience-detail="' + escapeAttr(id) + '"'
      } : null;
    }).filter(Boolean);
  }

  function favoriteEntriesHTML(type) {
    const entries = getFavoriteEntries(type);
    if (!entries.length) {
      return '<p class="favorites-empty">还没有收藏的' +
        (type === 'project' ? '非遗项目' : (type === 'product' ? '材料包' : '体验')) + '。</p>';
    }
    return '<div class="favorites-rows">' + entries.map(function (entry) {
      return '<div class="favorite-row">' +
        '<button class="favorite-row-main" type="button" ' + entry.openAttr + '>' +
          '<strong>' + escapeHTML(entry.title) + '</strong>' +
          '<small>' + escapeHTML(entry.meta) + '</small>' +
        '</button>' +
        '<button class="favorite-row-remove favorite-button is-active" type="button" ' +
          'data-favorite data-favorite-type="' + escapeAttr(entry.type) + '" ' +
          'data-favorite-id="' + escapeAttr(entry.id) + '" aria-pressed="true" aria-label="取消收藏' +
          escapeAttr(entry.title) + '">' + icon('close') + '</button>' +
      '</div>';
    }).join('') + '</div>';
  }

  function favoritesSectionHTML() {
    const favorites = state.favorites || emptyFavorites();
    const total = favorites.project.length + favorites.product.length + favorites.experience.length;
    return '<section class="profile-block" id="favoritesSection" aria-labelledby="favoritesTitle">' +
      '<div class="block-heading">' +
        '<h3 id="favoritesTitle">' + icon('heart') + '我的收藏</h3>' +
        '<span class="block-count">' + total + ' 项</span>' +
      '</div>' +
      '<div class="favorites-list" data-favorites-list>' +
        '<div class="favorites-group"><h4>非遗项目</h4>' + favoriteEntriesHTML('project') + '</div>' +
        '<div class="favorites-group"><h4>材料包</h4>' + favoriteEntriesHTML('product') + '</div>' +
        '<div class="favorites-group"><h4>体验</h4>' + favoriteEntriesHTML('experience') + '</div>' +
      '</div>' +
    '</section>';
  }

  /* ---------- B2 大字模式 ---------- */
  function isA11yLarge() {
    return document.documentElement.getAttribute('data-a11y') === 'large';
  }

  function updateA11yToggles() {
    const active = isA11yLarge();
    state.a11yLarge = active;
    document.querySelectorAll('[data-a11y-toggle]').forEach(function (button) {
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
      const value = button.querySelector('[data-a11y-state]');
      if (value) {
        value.textContent = active ? '已开启' : '已关闭';
      }
    });
  }

  function applyA11yPreference(large, silent) {
    if (large) {
      document.documentElement.setAttribute('data-a11y', 'large');
      try { window.localStorage.setItem('heritage_a11y', 'large'); } catch (error) {}
    } else {
      document.documentElement.removeAttribute('data-a11y');
      try { window.localStorage.removeItem('heritage_a11y'); } catch (error) {}
    }
    updateA11yToggles();
    if (!silent) {
      showToast(large ? '已开启大字模式。' : '已关闭大字模式。');
    }
  }

  function initA11yPreference() {
    let large = false;
    try {
      large = window.localStorage.getItem('heritage_a11y') === 'large';
    } catch (error) {
      large = false;
    }
    applyA11yPreference(large, true);
  }

  function toggleA11yMode() {
    applyA11yPreference(!isA11yLarge(), false);
  }

  function a11yToggleRowHTML() {
    const active = isA11yLarge();
    return '<button class="profile-menu-row a11y-toggle-row' + (active ? ' is-active' : '') + '" type="button" ' +
      'data-a11y-toggle aria-pressed="' + String(active) + '">' +
      '<span class="profile-menu-icon">' + icon('sparkles') + '</span>' +
      '<span><strong>大字模式</strong><small>字号放大 12% · 更大点击区 · 对比增强（本机记忆）</small></span>' +
      '<b class="profile-menu-state" data-a11y-state>' + (active ? '已开启' : '已关闭') + '</b>' +
    '</button>';
  }

  /* ---------- B2 朗读 ---------- */
  function getSpeechSupport() {
    return typeof window.speechSynthesis !== 'undefined' &&
      typeof window.SpeechSynthesisUtterance === 'function';
  }

  function stopSpeech() {
    if (!getSpeechSupport()) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
    } catch (error) {
      // 忽略取消失败。
    }
  }

  function resolveSpeakText(value) {
    if (!value) {
      return '';
    }
    let element = null;
    try {
      element = value.charAt(0) === '#' ? document.querySelector(value) : document.getElementById(value);
    } catch (error) {
      element = null;
    }
    return element ? String(element.textContent || '').replace(/\s+/g, ' ').trim() : '';
  }

  function startSpeech(button) {
    if (!button) {
      return;
    }
    const text = resolveSpeakText(button.getAttribute('data-speak') || '');
    if (!text) {
      showToast('暂无可朗读的内容。', { warm: true });
      return;
    }
    if (!getSpeechSupport()) {
      showToast('当前浏览器不支持朗读。', { warm: true });
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(text.slice(0, 800));
      utterance.lang = 'zh-CN';
      utterance.rate = 0.95;
      utterance.onerror = function (event) {
        const reason = event && event.error ? String(event.error) : '';
        // 用户主动停止/切换朗读会触发 interrupted/canceled，不当作错误提示。
        if (reason === 'interrupted' || reason === 'canceled') {
          return;
        }
        showToast('朗读中断，请稍后重试。', { warm: true });
      };
      window.speechSynthesis.speak(utterance);
      showToast('正在朗读介绍，可点击「停止朗读」。');
    } catch (error) {
      showToast('朗读失败，请稍后重试。', { warm: true });
    }
  }

  function speakButtonsHTML(targetSelector) {
    if (!targetSelector) {
      return '';
    }
    return '<button class="btn-secondary detail-utility" type="button" data-speak="' +
      escapeAttr(targetSelector) + '">' + icon('sparkles') + '朗读介绍</button>' +
      '<button class="btn-secondary detail-utility" type="button" data-speak-stop>' +
      icon('close') + '停止朗读</button>';
  }

  function speakTextBlockHTML(id, text) {
    if (!id || !text) {
      return '';
    }
    return '<p class="sr-only" id="' + escapeAttr(id) + '">' + escapeHTML(text) + '</p>';
  }

  /* ---------- B3 分享 ---------- */
  function buildShareUrl(type, id) {
    const base = window.location.href.split('#')[0].replace(/index\.html$/, '');
    return base + '#/home?share=' + encodeURIComponent(type) + '-' + encodeURIComponent(id);
  }

  function copyShareFallback(url) {
    copyText(url).then(function (copied) {
      showToast(copied ? '链接已复制，可粘贴分享。' : '复制失败，请手动复制地址栏链接。', copied ? {} : { warm: true });
    });
  }

  function shareTarget(type, id, name) {
    if (!type || !id) {
      return;
    }
    const url = buildShareUrl(type, id);
    const title = '湾区非遗 · ' + (name || getFavoriteLabel(type, id));
    if (navigator.share) {
      try {
        navigator.share({ title: title, text: '来自湾区非遗的分享', url: url }).then(function () {
          showToast('分享成功。');
        }).catch(function (error) {
          if (error && error.name === 'AbortError') {
            return;
          }
          copyShareFallback(url);
        });
        return;
      } catch (error) {
        // 继续走复制回退。
      }
    }
    copyShareFallback(url);
  }

  function shareButtonHTML(type, id, name) {
    if (!type || !id) {
      return '';
    }
    return '<button class="btn-secondary detail-utility" type="button" data-share ' +
      'data-share-type="' + escapeAttr(type) + '" data-share-id="' + escapeAttr(id) + '" ' +
      'data-share-name="' + escapeAttr(name || '') + '">' + icon('share') + '分享</button>';
  }

  function parseShareTargetFromHash() {
    const raw = window.location.hash || '';
    const index = raw.indexOf('?');
    if (index < 0) {
      return null;
    }
    const match = /(?:^|&)share=([^&]+)/.exec(raw.slice(index + 1));
    if (!match) {
      return null;
    }
    let value = '';
    try {
      value = decodeURIComponent(match[1]);
    } catch (error) {
      return null;
    }
    const separator = value.indexOf('-');
    if (separator <= 0) {
      return null;
    }
    const type = value.slice(0, separator);
    const id = value.slice(separator + 1);
    if (!id || ['project', 'experience'].indexOf(type) < 0) {
      return null;
    }
    return { type: type, id: id, key: type + '-' + id };
  }

  function handleShareLink() {
    const target = parseShareTargetFromHash();
    if (!target) {
      return false;
    }
    if (state.shareHandledKey === target.key) {
      return false;
    }
    state.shareHandledKey = target.key;
    try {
      window.history.replaceState(null, '', window.location.pathname + '#/home');
    } catch (error) {
      // 忽略历史记录写入失败。
    }
    window.setTimeout(function () {
      if (target.type === 'project') {
        openProjectDetail(target.id);
      } else {
        openExperienceDetail(target.id);
      }
    }, 320);
    return true;
  }

  /* ---------- 详情抽屉通用操作行 ---------- */
  function detailUtilityRowHTML(options) {
    const opts = options || {};
    let markup = favoriteButtonHTML(opts.type, opts.id, opts.name, 'detail-utility');
    markup += speakButtonsHTML(opts.speakTarget || '');
    markup += shareButtonHTML(opts.shareType || opts.type, opts.shareId || opts.id, opts.name);
    if (opts.mapView && opts.id) {
      markup += '<button class="btn-secondary detail-utility" type="button" data-map-view ' +
        'data-map-view-id="' + escapeAttr(opts.id) + '">' + icon('pin') + '在地图上查看</button>';
    }
    return '<div class="detail-utility-row">' + markup + '</div>';
  }
  /* ========================================================================
     v4.3 公网安全演示模式（Public Demo）
     - bootstrap.publicConfig（或 GET /api/v1/public-config）声明 demo 模式
     - 横幅 / 一键演示会话 / 关闭上传入口 / 隐藏审核台入口
     - 取不到配置时按普通模式降级，不改变 v4.2 行为
     ======================================================================== */
  const PUBLIC_DEMO_DISMISS_KEY = 'heritage_public_demo_dismissed';

  function isPublicDemo() {
    return Boolean(state.publicConfig && state.publicConfig.demo === true);
  }

  function publicDemoFeatures() {
    const config = state.publicConfig && typeof state.publicConfig === 'object' ? state.publicConfig : {};
    return config.features && typeof config.features === 'object' ? config.features : {};
  }

  function isPublicDemoDismissed() {
    try {
      return window.sessionStorage.getItem(PUBLIC_DEMO_DISMISS_KEY) === '1';
    } catch (error) {
      return false;
    }
  }

  function dismissPublicDemoBanner() {
    state.publicDemoDismissed = true;
    try {
      window.sessionStorage.setItem(PUBLIC_DEMO_DISMISS_KEY, '1');
    } catch (error) {
      // 隐私模式/禁用 storage 时仅本页生效。
    }
    const banner = document.getElementById('publicDemoBanner');
    if (banner) {
      banner.hidden = true;
    }
  }

  function applyPublicDemoUi() {
    const demo = isPublicDemo();
    if (demo) {
      document.documentElement.setAttribute('data-public-demo', '1');
    } else {
      document.documentElement.removeAttribute('data-public-demo');
    }
    const banner = document.getElementById('publicDemoBanner');
    if (banner) {
      banner.hidden = !demo || isPublicDemoDismissed();
    }
    if (!state.initialised) {
      return;
    }
    // 异步拿到配置后刷新当前页面的 demo 差异（登录页/我的页/创作者页）。
    if (state.route === 'login') {
      renderLoginPage();
    } else if (state.route === 'profile') {
      renderProfile();
    } else if (state.route === 'creator') {
      renderCreatorCenter();
    }
  }

  function applyPublicConfig(config) {
    if (!config || typeof config !== 'object') {
      return;
    }
    state.publicConfig = config;
    applyPublicDemoUi();
  }

  function loadPublicConfig() {
    const bootstrap = window.__GBA_BOOTSTRAP__;
    if (bootstrap && bootstrap.publicConfig && typeof bootstrap.publicConfig === 'object') {
      applyPublicConfig(bootstrap.publicConfig);
      return;
    }
    if (!API_MODE) {
      return;
    }
    // 兼容旧服务端：bootstrap 未带 publicConfig 时尝试 GET /public-config（双路径），失败静默降级普通模式。
    const paths = ['/api/v1/public-config', '/public-config'];
    function tryNext(index) {
      if (index >= paths.length) {
        return;
      }
      fetch(paths[index], { credentials: 'same-origin', cache: 'no-store' })
        .then(function (response) {
          if (!response.ok) {
            throw new Error('public-config HTTP ' + response.status);
          }
          return response.json();
        })
        .then(function (config) {
          if (config && typeof config === 'object') {
            applyPublicConfig(config);
          }
        })
        .catch(function () {
          tryNext(index + 1);
        });
    }
    tryNext(0);
  }

  function publicDemoLoginPageHTML() {
    const config = state.publicConfig && typeof state.publicConfig === 'object' ? state.publicConfig : {};
    const notice = safeString(config.notice, '公网演示版：不收集真实手机号，上传与审核已关闭，数据每日重置。');
    return (
      '<div class="auth-page auth-page--public-demo">' +
        '<section class="auth-hero auth-hero--public-demo">' +
          '<div class="auth-hero-photo" aria-hidden="true">' +
            '<img src="' + escapeAttr(embeddedAssetUrl('assets/images/opera-stage.webp')) + '" alt="">' +
          '</div>' +
          '<div class="auth-hero-copy">' +
            '<p class="eyebrow eyebrow--light">PUBLIC DEMO · NO SIGN-UP</p>' +
            '<h2>一键进入<br><em>湾区非遗演示</em></h2>' +
            '<p>无需手机号，随机昵称；演示数据每日重置，不会公开你的内容。</p>' +
          '</div>' +
          '<div class="auth-hero-tags">' +
            '<span>不收集手机号</span><span>上传已关闭</span><span>每日重置</span>' +
          '</div>' +
        '</section>' +
        '<section class="auth-card auth-card--public-demo" aria-labelledby="publicDemoLoginTitle">' +
          '<div class="auth-card-head">' +
            '<p class="eyebrow">PUBLIC DEMO</p>' +
            '<h2 id="publicDemoLoginTitle">一键进入演示</h2>' +
            '<p>点击即可创建匿名演示会话，无需手机号或密码。</p>' +
          '</div>' +
          '<button class="btn-primary auth-submit public-demo-enter" type="button" data-demo-session>' +
            icon('sparkles') + '一键进入演示' +
          '</button>' +
          '<p class="auth-demo-note">随机昵称 · 不收集手机号 · 上传与审核已关闭 · 数据每日重置</p>' +
          '<p class="public-demo-notice">' + escapeHTML(notice) + '</p>' +
          '<p class="auth-agreement">进入演示代表你同意 <a href="./legal/terms.html" target="_blank" rel="noopener">用户协议</a> 与 ' +
            '<a href="./legal/privacy.html" target="_blank" rel="noopener">隐私政策</a>；演示环境不收集真实手机号。</p>' +
        '</section>' +
        '<div class="auth-security">' +
          icon('lock') +
          '<p>公网演示版：无管理员入口、无文件上传；你提交的内容只对自己可见，服务端不公开未审内容。</p>' +
        '</div>' +
        legalLinksHTML() +
      '</div>'
    );
  }

  function startPublicDemoSession() {
    if (!API_MODE) {
      showToast('演示会话需要连接服务端。', { warm: true });
      return;
    }
    if (state.demoSessionPending) {
      return;
    }
    state.demoSessionPending = true;
    const button = document.querySelector('[data-demo-session]');
    if (button) {
      button.disabled = true;
    }
    showToast('正在创建演示会话…');
    api.post('/auth/demo-session', {}, { retry: false }).then(function () {
      showToast('演示会话已创建，正在进入…');
      window.setTimeout(function () {
        window.location.reload();
      }, 150);
    }).catch(function (error) {
      state.demoSessionPending = false;
      if (button) {
        button.disabled = false;
      }
      if (error && (error.code === 'RATE_LIMITED' || error.status === 429)) {
        showToast('演示会话创建过于频繁，请稍后再试。', { warm: true });
        return;
      }
      if (error && error.code === 'NOT_CONFIGURED') {
        showToast('当前实例未开启公网演示会话。', { warm: true });
        return;
      }
      apiHandleError(error, '创建演示会话失败，请稍后重试。');
    });
  }

  function publicDemoUploadNoticeHTML() {
    return (
      '<div class="upload-disabled-note" role="note">' + icon('lock') +
        '<span>公网演示版不开放上传</span>' +
      '</div>'
    );
  }

  function publicDemoPostNoteHTML() {
    return '提交后仅自己可见：公网演示版无人审核，内容不会公开。';
  }

  function publicDemoAccountMeta(user) {
    if (isPublicDemo()) {
      return '匿名演示会话 · 不收集手机号';
    }
    return user && user.provider === 'phone'
      ? '手机号 ' + accountPhoneLabel(user)
      : (user && user.provider === 'wechat' ? '微信演示身份' : '本地演示身份');
  }
  /* ------------------------------------------------------------------------
     13. Init
     ------------------------------------------------------------------------ */
  function initialiseContent() {
    renderRegionChips();
    renderRegionContent();
    renderExperiences();
    renderLatestWorks();
    renderCommunityFeed();
    renderMall();
    renderProfile();
    buildFallbackMap();
  }

  function initialiseRoute() {
    let route = parseRoute();
    if (!route) {
      route = 'home';
    }
    if (route === 'audit' && !state.auditUnlocked) {
      route = 'profile';
    }
    if (route === 'creator' && !isLoggedIn()) {
      state.loginReturnRoute = 'creator';
      state.authIntent = { type: 'creator' };
      route = 'login';
    }
    const targetHash = '#/' + route;
    if (window.location.hash !== targetHash) {
      try {
        window.history.replaceState(null, '', targetHash);
      } catch (error) {
        window.location.hash = targetHash;
      }
    }
    renderRoute(route, { initial: true });
  }

  function hideBootScreen() {
    const boot = document.getElementById('bootScreen');
    if (!boot) {
      return;
    }
    boot.classList.add('is-hidden');
    window.setTimeout(function () {
      boot.setAttribute('hidden', '');
    }, 520);
  }

  function resetDemoFromQuery() {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('reset') !== '1') {
        return false;
      }
      if (API_MODE) {
        url.searchParams.delete('reset');
        window.history.replaceState(null, '', url.toString());
        showToast('在线数据由服务端保存，?reset=1 不会重置服务端数据。', { warm: true });
        return false;
      }
      Object.keys(window.localStorage).forEach(function (key) {
        if (key.indexOf('heritage_') === 0) {
          window.localStorage.removeItem(key);
        }
      });
      url.searchParams.delete('reset');
      window.location.replace(url.toString());
      return true;
    } catch (error) {
      return false;
    }
  }

  function init() {
    if (resetDemoFromQuery()) {
      return;
    }
    initA11yPreference();
    loadFavorites();
    loadPublicConfig();
    initialiseContent();
    refreshStaticMapBadge();
    bindEvents();
    bindImageFallback();
    renderLatestWorks();
    // 先处理分享链接再规范化 hash：initialiseRoute 会把 #/home?share=... 重写成 #/home。
    handleShareLink();
    initialiseRoute();
    scheduleMapHint();
    state.initialised = true;
    uiReady = true;

    // 内容已渲染后再移除启动层；慢网下客户不会看到空白。
    window.requestAnimationFrame(function () {
      window.setTimeout(hideBootScreen, 80);
    });

    // v4.8：SW 注册延后到 load 后的 requestIdleCallback，避免与首屏关键资源竞争；
    // 就绪后仅把已下载的数据/脚本与首屏图片写入 runtime cache，不重复下载大 data.js。
    scheduleServiceWorkerRegistration();
    var prefetchRegion = getSelectedRegion();
    scheduleDetailsPrefetch(prefetchRegion && prefetchRegion.id);
  }

  init();
})();
