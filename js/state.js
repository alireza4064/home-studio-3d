// Project state, freeform wall segments, multi-project storage & URL sharing codec

export const RUG_CATALOG = [
  { id: 'rug-vintage-cypress', refId: 'ref-6',              label: 'وینتیج سرو',    url: './assets/rugs/rug-1.jpg', crop: [0, 0, 1, 1] },
  { id: 'rug-afshan',          refId: 'ref-rug-afshan',     label: 'افشان گل‌ریز',  url: './assets/rugs/rug-2.jpg', crop: [0, 0, 1, 1] },
  { id: 'rug-patina',          refId: 'ref-rug-patina',     label: 'پتینه خردلی',   url: './assets/rugs/rug-3.jpg', crop: [0, 0, 1, 1] },
  { id: 'rug-peach',           refId: 'ref-rug-peach',      label: 'هلویی-آجری',    url: './assets/rugs/rug-4.jpg', crop: [0, 0, 1, 1] },
  { id: 'rug-sultanabad',      refId: 'ref-rug-sultanabad', label: 'سلطان‌آباد',    url: './assets/rugs/rug-5.jpg', crop: [0, 0, 1, 1] }
];

export const REAL_GALLERY = [
  { id: 'gal-1', title: 'فرش ۱: وینتیج سرو و گل (کرم-سبز سدری)',      tag: 'طرح اصلی',     url: './assets/renders/render-rug-1.jpg' },
  { id: 'gal-2', title: 'فرش ۲: افشان گل‌ریز (کرم-آجری، حاشیه آبی)',  tag: 'زنده و شفاف',  url: './assets/renders/render-rug-2.jpg' },
  { id: 'gal-3', title: 'فرش ۳: وینتیج پتینه (طوسی-کرم، حاشیه خردلی)', tag: 'مدرن و آرام',  url: './assets/renders/render-rug-3.jpg' },
  { id: 'gal-4', title: 'فرش ۴: وینتیج هلویی-آجری (حاشیه کرم)',       tag: 'گرم و صمیمی',  url: './assets/renders/render-rug-4.jpg' },
  { id: 'gal-5', title: 'فرش ۵: سلطان‌آباد (زمینه کرم، حاشیه لاکی)',   tag: 'اصیل و لوکس',  url: './assets/renders/render-rug-5.jpg' },
  { id: 'gal-6', title: 'فرش ۶: وینتیج گل‌درشت (آبی-آجری)',           tag: 'متعادل',       url: './assets/renders/render-rug-6.jpg' },
  { id: 'gal-7', title: 'فرش ۷: پتینه ترنج‌دار (آبی-طلایی)',           tag: 'کلاسیک مدرن',  url: './assets/renders/render-rug-7.jpg' },
  { id: 'gal-8', title: 'فرش ۸: عشایری قشقایی (فیروزه‌ای-آجری)',      tag: 'خاص و هنری',   url: './assets/renders/render-rug-8.jpg' },
  { id: 'gal-9', title: 'فرش ۹: گل‌فرنگ (کرم-آجری-سرمه‌ای)',          tag: 'پرنقش و گرم',  url: './assets/renders/render-rug-9.jpg' }
];

export const DEFAULT_REFS = [
  { id: 'ref-base-room',      label: 'الگوی رندر خانه ما ⭐',     url: './assets/renders/render-rug-1.jpg' },
  { id: 'ref-1',              label: 'میز وسط و مبل',            url: './assets/refs/ref-1.jpg' },
  { id: 'ref-2',              label: 'تک‌نفره آجری',              url: './assets/refs/ref-2.jpg' },
  { id: 'ref-3',              label: 'مبل روشن واقعی',            url: './assets/refs/ref-3.jpg' },
  { id: 'ref-4',              label: 'پذیرایی واقعی',             url: './assets/refs/ref-4.jpg' },
  { id: 'ref-5',              label: 'آشپزخانه و جزیره',          url: './assets/refs/ref-5.jpg' },
  { id: 'ref-6',              label: 'فرش ۱: وینتیج سرو',        url: './assets/rugs/rug-1.jpg' },
  { id: 'ref-rug-afshan',     label: 'فرش ۲: افشان گل‌ریز',       url: './assets/rugs/rug-2.jpg' },
  { id: 'ref-rug-patina',     label: 'فرش ۳: پتینه خردلی',        url: './assets/rugs/rug-3.jpg' },
  { id: 'ref-rug-peach',      label: 'فرش ۴: هلویی-آجری',         url: './assets/rugs/rug-4.jpg' },
  { id: 'ref-rug-sultanabad', label: 'فرش ۵: سلطان‌آباد لاکی',     url: './assets/rugs/rug-5.jpg' },
  { id: 'ref-7',              label: 'دیوار تلویزیون',            url: './assets/refs/ref-7.jpg' },
  { id: 'ref-8',              label: 'ناهارخوری و تراس',          url: './assets/refs/ref-8.jpg' }
];

export function createDefaultPlan(name = 'پذیرایی ۵×۱۱') {
  return {
    id: 'proj-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    name,
    updatedAt: new Date().toISOString(),
    room: { w: 5.0, h: 11.3, ceilingH: 2.95 },
    snap: true,
    showDims: true,
    // Exact apartment geometry calibrated from the 12 finished photos (1.20m floor tile grid!)
    walls: [
      // Main 5.0m x 11.3m Hall Perimeter Walls (with standard living window recessed to full terrace depth x = 6.15!)
      { id: 'w-hall-top',   name: 'دیوار بالای ناهارخوری',    x1: 0,    y1: 0,    x2: 5.0,  y2: 0,    thickness: 0.18, height: 2.95, color: '#f3f1ec' },
      { id: 'w-hall-right', name: 'دیوار تراس و ستون (راست)', x1: 5.0,  y1: 0,    x2: 5.0,  y2: 6.95, thickness: 0.18, height: 2.95, color: '#f3f1ec' },
      { id: 'w-win-step',   name: 'تورفتگی عمق تراس',         x1: 5.0,  y1: 6.95, x2: 6.15, y2: 6.95, thickness: 0.18, height: 2.95, color: '#f3f1ec' },
      { id: 'w-win-outer',  name: 'دیوار بیرونی پنجره نشیمن', x1: 6.15, y1: 6.95, x2: 6.15, y2: 11.3, thickness: 0.18, height: 2.95, color: '#f3f1ec' },
      { id: 'w-hall-tv',    name: 'دیوار تلویزیون (پایین)',   x1: 0,    y1: 11.3, x2: 6.15, y2: 11.3, thickness: 0.18, height: 2.95, color: '#f3f1ec' },
      { id: 'w-hall-left',  name: 'دیوار چپ ناهارخوری',       x1: 0,    y1: 0,    x2: 0,    y2: 4.45, thickness: 0.18, height: 2.95, color: '#f3f1ec' },
      // Entrance Hallway & Exact L-Shaped Private Wing Walls (with real doorway openings for entry-door & dirty-door!)
      { id: 'w-entry-top-l', name: 'دیوار راهرو (سمت چپ درب)',  x1: -7.8,  y1: 4.45, x2: -1.80, y2: 4.45, thickness: 0.18, height: 2.95, color: '#f3f1ec' },
      { id: 'w-entry-top-r', name: 'دیوار راهرو (سمت راست درب)', x1: -0.70, y1: 4.45, x2: 0,     y2: 4.45, thickness: 0.18, height: 2.95, color: '#f3f1ec' },
      // Kitchen perimeter walls (split around dirty-kitchen sliding smoked-glass door opening y: 9.55..10.75!)
      { id: 'w-kit-left',    name: 'دیوار یخچال و کافی‌بار',    x1: -3.5,  y1: 6.3,  x2: -3.5,  y2: 9.55, thickness: 0.16, height: 2.95, color: '#f3f1ec' },
      { id: 'w-kit-left-b',  name: 'دیوار کنار درب مطبخ',       x1: -3.5,  y1: 10.75, x2: -3.5, y2: 11.3, thickness: 0.16, height: 2.95, color: '#f3f1ec' },
      { id: 'w-kit-bot',     name: 'دیوار گاز و سینک',          x1: -3.5,  y1: 11.3, x2: 0,     y2: 11.3, thickness: 0.16, height: 2.95, color: '#f3f1ec' },
      // WC (پشت کافی‌بار و یخچال) & Dirty Kitchen (مطبخ) — x: -5.6..-3.5
      { id: 'w-wc-top',      name: 'دیوار بالای دستشویی',      x1: -5.6,  y1: 6.3,  x2: -4.4,  y2: 6.3,  thickness: 0.14, height: 2.95, color: '#e5e2dc' },
      { id: 'w-wc-left',     name: 'دیوار چپ دستشویی و مطبخ',  x1: -5.6,  y1: 6.3,  x2: -5.6,  y2: 11.3, thickness: 0.16, height: 2.95, color: '#e5e2dc' },
      { id: 'w-dirty-top',   name: 'دیوار بین دستشویی و مطبخ', x1: -5.6,  y1: 8.8,  x2: -3.5,  y2: 8.8,  thickness: 0.14, height: 2.95, color: '#e5e2dc' },
      { id: 'w-dirty-bot',   name: 'دیوار پایین مطبخ',         x1: -5.6,  y1: 11.3, x2: -3.5,  y2: 11.3, thickness: 0.16, height: 2.95, color: '#e5e2dc' },
      // Lightwell / Patio gap (x: -7.8..-5.6, y: 6.3..11.3) -> Lower Hallway & Bath right wall at x = -7.8
      { id: 'w-patio-top',   name: 'دیوار بالای نورگیر',       x1: -7.8,  y1: 6.3,  x2: -5.6,  y2: 6.3,  thickness: 0.16, height: 2.95, color: '#f3f1ec' },
      { id: 'w-hall-v-r',    name: 'دیوار راست راهروی عمودی و حمام', x1: -7.8, y1: 6.3, x2: -7.8, y2: 11.3, thickness: 0.16, height: 2.95, color: '#f3f1ec' },
      // Top-Left Master Bedroom + Master Bath (x: -11.8..-7.8, y: 0.6..4.45)
      { id: 'w-master-top',  name: 'دیوار بالای اتاق مستر',    x1: -11.8, y1: 0.6,  x2: -7.8,  y2: 0.6,  thickness: 0.18, height: 2.95, color: '#f3f1ec' },
      { id: 'w-master-r',    name: 'دیوار راست اتاق مستر',     x1: -7.8,  y1: 0.6,  x2: -7.8,  y2: 4.45, thickness: 0.16, height: 2.95, color: '#f3f1ec' },
      { id: 'w-master-bot',  name: 'دیوار پایین اتاق مستر',    x1: -11.8, y1: 4.45, x2: -8.8,  y2: 4.45, thickness: 0.14, height: 2.95, color: '#f3f1ec' },
      // Far-Left Outer Wall (x = -11.8, y = 0.6..11.3) & Bottom Outer Wall (x = -11.8..-7.8, y = 11.3)
      { id: 'w-wing-far',    name: 'دیوار انتهایی اتاق‌ها',    x1: -11.8, y1: 0.6,  x2: -11.8, y2: 11.3, thickness: 0.18, height: 2.95, color: '#f3f1ec' },
      { id: 'w-wing-bot',    name: 'دیوار پایین اتاق و حمام',  x1: -11.8, y1: 11.3, x2: -7.8,  y2: 11.3, thickness: 0.18, height: 2.95, color: '#f3f1ec' },
      // Center Smaller Bedroom (x: -11.8..-9.5, y: 4.45..7.75) & Bottom-Left Large Bedroom (x: -11.8..-9.5, y: 7.75..11.3)
      { id: 'w-mid-r1',      name: 'دیوار راست اتاق وسط (بالا)', x1: -9.5, y1: 4.45, x2: -9.5, y2: 5.75, thickness: 0.14, height: 2.95, color: '#f3f1ec' },
      { id: 'w-mid-r2',      name: 'دیوار راست اتاق وسط (پایین)', x1: -9.5, y1: 6.75, x2: -9.5, y2: 7.75, thickness: 0.14, height: 2.95, color: '#f3f1ec' },
      { id: 'w-mid-bot',     name: 'دیوار بین اتاق وسط و بزرگ', x1: -11.8, y1: 7.75, x2: -9.5, y2: 7.75, thickness: 0.14, height: 2.95, color: '#f3f1ec' },
      { id: 'w-bed3-r',      name: 'دیوار بین اتاق بزرگ و حمام', x1: -9.5, y1: 8.75, x2: -9.5, y2: 11.3, thickness: 0.14, height: 2.95, color: '#f3f1ec' }
    ],
    items: [
      // Background Zones (z = -2)
      { id: 'zone-kitchen',     type: 'zone-kitchen', name: 'آشپزخانه',               x: -1.75, y: 8.8,   w: 3.5, h: 5.0,  angle: 0, color: '#f3ede3', stroke: '#9c9282', visible: true, locked: true, z: -2 },
      { id: 'zone-terrace',     type: 'zone-terrace', name: 'تراس',                   x: 5.58,  y: 2.75,  w: 1.15, h: 4.8,  angle: 0, color: '#e6e2d8', stroke: '#7b7870', visible: true, locked: true, z: -2 },
      { id: 'zone-win-bay',     type: 'zone-room',    name: 'فضای پنجره نشیمن',       x: 5.58,  y: 9.12,  w: 1.15, h: 4.35, angle: 0, color: '#f5f3ee', stroke: '#94a3b8', visible: true, locked: true, z: -2 },
      { id: 'zone-hallway',     type: 'zone-room',    name: 'راهرو و ورودی',          x: -4.75, y: 5.38,  w: 9.5, h: 1.85, angle: 0, color: '#eaedf0', stroke: '#64748b', visible: true, locked: true, z: -2 },
      { id: 'zone-hallway-v',   type: 'zone-room',    name: 'راهروی اتاق‌ها',         x: -8.65, y: 7.55,  w: 1.7, h: 2.5,  angle: 0, color: '#eaedf0', stroke: '#64748b', visible: true, locked: true, z: -2 },
      { id: 'zone-wc',          type: 'zone-room',    name: 'دستشویی',                x: -4.55, y: 7.55,  w: 2.1, h: 2.5,  angle: 0, color: '#e2ecf0', stroke: '#64748b', visible: true, locked: true, z: -2 },
      { id: 'zone-dirty',       type: 'zone-kitchen', name: 'مطبخ',                   x: -4.55, y: 10.05, w: 2.1, h: 2.5,  angle: 0, color: '#e5e0d8', stroke: '#64748b', visible: true, locked: true, z: -2 },
      { id: 'zone-master',      type: 'zone-room',    name: 'اتاق بزرگ (مستر)',       x: -9.8,  y: 2.52,  w: 4.0, h: 3.85, angle: 0, color: '#eef2f5', stroke: '#64748b', visible: true, locked: true, z: -2 },
      { id: 'zone-master-bath', type: 'zone-room',    name: 'حمام مستر',              x: -8.7,  y: 1.65,  w: 1.7, h: 1.9,  angle: 0, color: '#e2ecf0', stroke: '#64748b', visible: true, locked: true, z: -2 },
      { id: 'zone-bed-mid',     type: 'zone-room',    name: 'اتاق وسط',               x: -10.65, y: 6.1,  w: 2.3, h: 3.3,  angle: 0, color: '#f0f3f6', stroke: '#64748b', visible: true, locked: true, z: -2 },
      { id: 'zone-bed-large',   type: 'zone-room',    name: 'اتاق بزرگ',              x: -10.65, y: 9.52, w: 2.3, h: 3.55, angle: 0, color: '#eef2f5', stroke: '#64748b', visible: true, locked: true, z: -2 },
      { id: 'zone-bath-main',   type: 'zone-room',    name: 'حمام',                   x: -8.65, y: 10.05, w: 1.7, h: 2.5,  angle: 0, color: '#e2ecf0', stroke: '#64748b', visible: true, locked: true, z: -2 },

      // Structural Columns / Piers seen in actual apartment photos
      { id: 'col-win-pier', type: 'column', name: 'ستون بین پنجره‌ها', x: 4.84,  y: 6.15, w: 0.36, h: 1.65, angle: 0, color: '#f3f1ec', stroke: '#94a3b8', visible: true, locked: true, z: 4 },
      { id: 'col-entry',    type: 'column', name: 'ستون ورودی',        x: -0.38, y: 4.08, w: 0.76, h: 0.76, angle: 0, color: '#f3f1ec', stroke: '#94a3b8', visible: true, locked: true, z: 4 },

      // Doors along the L-Shaped Hallway
      { id: 'entry-door',  type: 'glass-door', name: 'درب ورودی آپارتمان', x: -1.25, y: 4.45, w: 1.05, h: 0.16, angle: 0,   color: '#374151', stroke: '#111827', visible: true, locked: true, z: 4 },
      { id: 'door-wc',     type: 'door',       name: 'درب دستشویی',        x: -3.95, y: 6.30, w: 0.75, h: 0.75, angle: 0,   color: '#cbd5e1', stroke: '#64748b', visible: true, locked: true, z: 4 },
      { id: 'door-master', type: 'door',       name: 'درب اتاق مستر',      x: -8.30, y: 4.45, w: 0.85, h: 0.85, angle: 180, color: '#cbd5e1', stroke: '#64748b', visible: true, locked: true, z: 4 },
      { id: 'door-mid',    type: 'door',       name: 'درب اتاق وسط',       x: -9.50, y: 6.25, w: 0.85, h: 0.85, angle: 90,  color: '#cbd5e1', stroke: '#64748b', visible: true, locked: true, z: 4 },
      { id: 'door-bed3',   type: 'door',       name: 'درب اتاق بزرگ',      x: -9.50, y: 8.25, w: 0.85, h: 0.85, angle: 90,  color: '#cbd5e1', stroke: '#64748b', visible: true, locked: true, z: 4 },
      { id: 'door-bath',   type: 'door',       name: 'درب حمام',           x: -8.65, y: 8.80, w: 0.75, h: 0.75, angle: 0,   color: '#cbd5e1', stroke: '#64748b', visible: true, locked: true, z: 4 },

      // Smoked-Glass Master Bathroom Enclosure (حمام مستر تمام شیشه دودی!)
      { id: 'mbath-glass-l',    type: 'glass-wall', name: 'شیشه دودی حمام مستر',     x: -9.55, y: 1.60, w: 0.08, h: 2.00, angle: 0, color: '#111827', stroke: '#0f172a', visible: true, locked: true, z: 4 },
      { id: 'mbath-glass-b',    type: 'glass-wall', name: 'شیشه دودی حمام مستر',     x: -9.08, y: 2.60, w: 0.94, h: 0.08, angle: 0, color: '#111827', stroke: '#0f172a', visible: true, locked: true, z: 4 },
      { id: 'door-master-bath', type: 'glass-door', name: 'درب شیشه‌ای حمام مستر',    x: -8.22, y: 2.60, w: 0.80, h: 0.08, angle: 0, color: '#1e293b', stroke: '#0f172a', visible: true, locked: true, z: 4 },

      // Kitchen Cabinetry (exact layout: stove/sink wall + fridge/oven/coffee-bar back wall + dirty kitchen sliding smoked glass door)
      { id: 'cab-stove', type: 'cabinet', name: 'گاز و سینک + کمد کنار TV', x: -1.75, y: 10.95, w: 3.4, h: 0.65, angle: 0, color: '#d8cfc0', stroke: '#8c7d6b', visible: true, locked: true, z: 1 },
      { id: 'cab-right', type: 'cabinet', name: 'فر، یخچال و کافی‌بار',    x: -3.15, y: 7.95,  w: 0.65, h: 3.2, angle: 0, color: '#d8cfc0', stroke: '#8c7d6b', visible: true, locked: true, z: 1 },
      { id: 'dirty-door', type: 'glass-door', name: 'درب کشویی مطبخ',       x: -3.5,  y: 10.15, w: 0.18, h: 1.18, angle: 0, color: '#1e293b', stroke: '#0f172a', visible: true, locked: true, z: 4 },

      // Exact Right Wall Windows (4.8m floor-to-ceiling terrace glass + 1.65m pier + 2.6m living room window recessed to outer terrace depth!)
      { id: 'win-terrace', type: 'window-terrace', name: 'پنجره قدی تراس', x: 5.0,  y: 2.75, w: 0.18, h: 4.80, angle: 0, color: '#0ea5e9', stroke: '#0369a1', visible: true, locked: true, z: 4 },
      { id: 'win-std',     type: 'window',         name: 'پنجره نشیمن',    x: 6.15, y: 9.05, w: 0.18, h: 2.60, angle: 0, color: '#38bdf8', stroke: '#0284c7', visible: true, locked: true, z: 4 },

      // Main Living Rug (9m² default: 2.5 x 3.5m) + Bedroom Rugs
      { id: 'rug-main',   type: 'rug', name: 'فرش نشیمن',     x: 2.55,   y: 8.35, w: 2.5,  h: 3.5, angle: 0, color: '#ebe4d4', stroke: '#9b8d70', rugStyle: 'vintage-sage',   visible: true, locked: false, z: 0 },
      { id: 'rug-master', type: 'rug', name: 'فرش اتاق مستر', x: -10.45, y: 2.45, w: 1.85, h: 2.4, angle: 0, color: '#ebe4d4', stroke: '#9b8d70', rugStyle: 'vintage-patina', visible: true, locked: false, z: 0 },
      { id: 'rug-mid',    type: 'rug', name: 'فرش اتاق وسط',  x: -10.65, y: 6.10, w: 1.50, h: 2.1, angle: 0, color: '#ebe4d4', stroke: '#9b8d70', rugStyle: 'vintage-peach',  visible: true, locked: false, z: 0 },
      { id: 'rug-large',  type: 'rug', name: 'فرش اتاق بزرگ', x: -10.65, y: 9.55, w: 1.60, h: 2.3, angle: 0, color: '#ebe4d4', stroke: '#9b8d70', rugStyle: 'vintage-sage',   visible: true, locked: false, z: 0 },

      // Exact Living & Dining Furniture (sofa-console rotated 180° to face into the living room!)
      { id: 'tv',           type: 'tv',           name: 'میز تلویزیون',     x: 2.45, y: 11.02, w: 2.3,  h: 0.45, angle: 0,   color: '#8c5a36', stroke: '#54351e', visible: true, locked: false, z: 2 },
      { id: 'sofa-console', type: 'sofa-console', name: 'کاناپه کنسول‌دار', x: 4.35, y: 8.45,  w: 0.92, h: 2.75, angle: 180, color: '#f4f0e6', stroke: '#8c8070', visible: true, locked: false, z: 2 },
      { id: 'sofa-2',       type: 'sofa',         name: 'کاناپه سه‌نفره',   x: 1.02, y: 8.45,  w: 0.92, h: 2.25, angle: 0,   color: '#f4f0e6', stroke: '#8c8070', visible: true, locked: false, z: 2 },
      { id: 'arm-1',        type: 'armchair',     name: 'تک‌نفره آجری ۱',   x: 1.80, y: 6.40,  w: 0.80, h: 0.80, angle: -15, color: '#d4653f', stroke: '#8e3b1f', visible: true, locked: false, z: 3 },
      { id: 'arm-2',        type: 'armchair',     name: 'تک‌نفره آجری ۲',   x: 3.30, y: 6.40,  w: 0.80, h: 0.80, angle: 15,  color: '#d4653f', stroke: '#8e3b1f', visible: true, locked: false, z: 3 },
      { id: 'coffee',       type: 'coffee',       name: 'میز وسط دوتکه',    x: 2.55, y: 8.50,  w: 1.15, h: 0.80, angle: 0,   color: '#c85a32', stroke: '#7a3b1e', visible: true, locked: false, z: 3 },
      { id: 'dining',       type: 'dining',       name: 'ناهارخوری ۸ نفره', x: 2.50, y: 2.35,  w: 2.35, h: 1.05, angle: 0,   color: '#9c6840', stroke: '#664022', visible: true, locked: false, z: 2 },
      { id: 'island',       type: 'island',       name: 'جزیره آشپزخانه',   x: -0.45, y: 8.35, w: 0.95, h: 2.85, angle: 0,   color: '#b47b4e', stroke: '#7a4f2d', visible: true, locked: false, z: 2 },
      { id: 'stool-1',      type: 'stool',        name: 'صندلی جزیره ۱',    x: 0.22, y: 7.75,  w: 0.44, h: 0.44, angle: 0,   color: '#d4653f', stroke: '#8e3b1f', visible: true, locked: false, z: 3 },
      { id: 'stool-2',      type: 'stool',        name: 'صندلی جزیره ۲',    x: 0.22, y: 8.55,  w: 0.44, h: 0.44, angle: 0,   color: '#d4653f', stroke: '#8e3b1f', visible: true, locked: false, z: 3 },
      { id: 'plant-1',      type: 'plant',        name: 'گلدان کنار پنجره', x: 5.55, y: 10.65, w: 0.55, h: 0.55, angle: 0,   color: '#4d7c5b', stroke: '#2c4f37', visible: true, locked: false, z: 3 },

      // Furnished Bedrooms (Beds + Lamps/Decor)
      { id: 'bed-master',   type: 'bed',          name: 'تخت اتاق مستر',    x: -10.65, y: 2.05, w: 1.75, h: 2.00, angle: 90, color: '#f3efe6', stroke: '#8c8070', visible: true, locked: false, z: 2 },
      { id: 'bed-mid',      type: 'bed',          name: 'تخت اتاق وسط',     x: -10.72, y: 5.55, w: 1.35, h: 1.95, angle: 90, color: '#f3efe6', stroke: '#8c8070', visible: true, locked: false, z: 2 },
      { id: 'bed-large',    type: 'bed',          name: 'تخت اتاق بزرگ',    x: -10.70, y: 9.85, w: 1.60, h: 2.00, angle: 90, color: '#f3efe6', stroke: '#8c8070', visible: true, locked: false, z: 2 }
    ]
  };
}

export function createBlankPlan(name = 'نقشه جدید') {
  return {
    id: 'proj-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    name,
    updatedAt: new Date().toISOString(),
    room: { w: 5.0, h: 8.0, ceilingH: 2.9 },
    snap: true,
    showDims: true,
    walls: [
      { id: 'w-top',   name: 'دیوار بالا',  x1: 0, y1: 0,   x2: 5.0, y2: 0,   thickness: 0.18, height: 2.9, color: '#f3f1ec' },
      { id: 'w-right', name: 'دیوار راست',  x1: 5.0, y1: 0, x2: 5.0, y2: 8.0, thickness: 0.18, height: 2.9, color: '#f3f1ec' },
      { id: 'w-bot',   name: 'دیوار پایین', x1: 0, y1: 8.0, x2: 5.0, y2: 8.0, thickness: 0.18, height: 2.9, color: '#f3f1ec' },
      { id: 'w-left',  name: 'دیوار چپ',    x1: 0, y1: 0,   x2: 0,   y2: 8.0, thickness: 0.18, height: 2.9, color: '#f3f1ec' }
    ],
    items: [
      { id: 'rug-main', type: 'rug', name: 'فرش نشیمن', x: 2.5, y: 4.0, w: 2.5, h: 3.5, angle: 0, color: '#ebe4d4', stroke: '#9b8d70', rugStyle: 'vintage-sage', visible: true, locked: false, z: 0 }
    ]
  };
}

// Auto-upgrade any older saved plan so its 4 main hall walls become freely editable too
export function ensureEditableWalls(plan) {
  if (!plan.walls) plan.walls = [];
  if (plan.spaceType === 'garden' || plan.walls.some(w => String(w.id).startsWith('w-land-'))) {
    return plan;
  }
  const hasHallWall = plan.walls.some(w => w.id === 'w-hall-tv' || w.id === 'w-hall-top' || w.id === 'w-top');
  if (!hasHallWall && plan.room) {
    const rw = plan.room.w || 5.0, rh = plan.room.h || 11.3, ch = plan.room.ceilingH || 2.95;
    plan.walls.unshift(
      { id: 'w-hall-top',   name: 'دیوار بالای ناهارخوری', x1: 0,  y1: 0,  x2: rw, y2: 0,  thickness: 0.18, height: ch, color: '#f3f1ec' },
      { id: 'w-hall-right', name: 'دیوار پنجره‌ها (راست)',  x1: rw, y1: 0,  x2: rw, y2: rh, thickness: 0.18, height: ch, color: '#f3f1ec' },
      { id: 'w-hall-tv',    name: 'دیوار تلویزیون (پایین)', x1: 0,  y1: rh, x2: rw, y2: rh, thickness: 0.18, height: ch, color: '#f3f1ec' },
      { id: 'w-hall-left',  name: 'دیوار چپ ناهارخوری',     x1: 0,  y1: 0,  x2: 0,  y2: Math.min(4.7, rh), thickness: 0.18, height: ch, color: '#f3f1ec' }
    );
  }
  return plan;
}

export function createPlanFromOnboarding(opts = {}) {
  const spaceType = opts.spaceType || 'apartment';
  const name = (opts.name || '').trim() || (
    spaceType === 'garden' ? 'باغ و محوطه جدید'
    : spaceType === 'villa' ? 'ویلای جدید'
    : spaceType === 'office' ? 'دفتر کار جدید'
    : 'نقشه جدید'
  );

  // === GARDEN / LAND FROM SATELLITE AERIAL MAP ===
  if (spaceType === 'garden') {
    const w = Math.max(4, +(opts.w || 25).toFixed(2));
    const h = Math.max(4, +(opts.h || 35).toFixed(2));
    const fenceH = +(opts.ceilingH || 2.4);
    const poly = Array.isArray(opts.polygonMeters) && opts.polygonMeters.length >= 3
      ? opts.polygonMeters
      : [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];

    const walls = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      walls.push({
        id: `w-land-${i + 1}`,
        name: `دیوار ضلع ${i + 1}`,
        x1: +a.x.toFixed(2),
        y1: +a.y.toFixed(2),
        x2: +b.x.toFixed(2),
        y2: +b.y.toFixed(2),
        thickness: 0.25,
        height: fenceH,
        color: '#dfd8cc'
      });
    }

    const items = [];
    const extras = opts.gardenExtras || {};

    // 1) Add AI-detected real buildings, pools, gazebos, trees, and paths from the satellite photo!
    const detected = Array.isArray(opts.detectedItems) ? opts.detectedItems : [];
    const styleMap = {
      villa:  { color: '#efe9df', stroke: '#7c6f60', z: 2, defName: 'بنای ویلا' },
      pool:   { color: '#38bdf8', stroke: '#0284c7', z: 1, defName: 'استخر' },
      gazebo: { color: '#b47b4e', stroke: '#6b4423', z: 2, defName: 'آلاچیق' },
      tree:   { color: '#2f6f44', stroke: '#1b4328', z: 3, defName: 'درخت' },
      path:   { color: '#d6cfc2', stroke: '#948b7c', z: 0, defName: 'مسیر سنگفرش' }
    };
    detected.forEach((d, idx) => {
      const st = styleMap[d.type];
      if (!st) return;
      items.push({
        id: `ai-${d.type}-${idx + 1}`,
        type: d.type,
        name: d.name || `${st.defName} ${idx + 1}`,
        x: +d.x.toFixed(2),
        y: +d.y.toFixed(2),
        w: +Math.max(1.0, d.w).toFixed(2),
        h: +Math.max(1.0, d.h).toFixed(2),
        angle: Math.round(d.angle || 0),
        color: st.color,
        stroke: st.stroke,
        visible: true,
        locked: false,
        z: st.z
      });
    });

    // Add AI-detected internal walls
    const detWalls = Array.isArray(opts.detectedWalls) ? opts.detectedWalls : [];
    detWalls.forEach((dw, idx) => {
      walls.push({
        id: `w-land-int-${idx + 1}`,
        name: dw.name || `دیوار داخلی ${idx + 1}`,
        x1: +dw.x1.toFixed(2), y1: +dw.y1.toFixed(2),
        x2: +dw.x2.toFixed(2), y2: +dw.y2.toFixed(2),
        thickness: 0.20, height: fenceH * 0.85, color: '#dfd8cc'
      });
    });

    // 2) Optional manual starter items (placed cleanly around polygon centroid)
    const cx = +(poly.reduce((s, p) => s + p.x, 0) / poly.length).toFixed(2);
    const cy = +(poly.reduce((s, p) => s + p.y, 0) / poly.length).toFixed(2);
    if (extras.villa && !items.some(i => i.type === 'villa')) {
      const vw = Math.min(9, Math.max(4, +(w * 0.28).toFixed(1)));
      const vh = Math.min(7, Math.max(3.5, +(h * 0.20).toFixed(1)));
      items.push({ id: 'villa-1', type: 'villa', name: 'بنای ویلا', x: cx, y: +(cy - h * 0.14).toFixed(2), w: vw, h: vh, angle: 0, color: '#efe9df', stroke: '#7c6f60', visible: true, locked: false, z: 2 });
    }
    if (extras.pool && !items.some(i => i.type === 'pool')) {
      const pw = Math.min(4.5, Math.max(2.5, +(w * 0.16).toFixed(1)));
      const ph = Math.min(8.0, Math.max(4, +(h * 0.22).toFixed(1)));
      items.push({ id: 'pool-1', type: 'pool', name: 'استخر', x: +(cx - w * 0.12).toFixed(2), y: +(cy + h * 0.10).toFixed(2), w: pw, h: ph, angle: 0, color: '#38bdf8', stroke: '#0284c7', visible: true, locked: false, z: 1 });
    }
    if (extras.gazebo && !items.some(i => i.type === 'gazebo')) {
      items.push({ id: 'gazebo-1', type: 'gazebo', name: 'آلاچیق', x: +(cx + w * 0.14).toFixed(2), y: +(cy + h * 0.12).toFixed(2), w: 3.4, h: 3.4, angle: 0, color: '#b47b4e', stroke: '#6b4423', visible: true, locked: false, z: 2 });
    }
    if (extras.trees && !items.some(i => i.type === 'tree')) {
      poly.slice(0, 4).forEach((p, idx) => {
        // Pull tree 22% inward toward centroid so it ALWAYS sits cleanly inside the garden walls!
        const tx = p.x + (cx - p.x) * 0.22;
        const ty = p.y + (cy - p.y) * 0.22;
        items.push({ id: `tree-${idx + 1}`, type: 'tree', name: `درخت ${idx + 1}`, x: +tx.toFixed(2), y: +ty.toFixed(2), w: 2.4, h: 2.4, angle: 0, color: '#2f6f44', stroke: '#1b4328', visible: true, locked: false, z: 3 });
      });
    }

    return {
      id: 'proj-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      name,
      spaceType: 'garden',
      groundType: opts.groundType || 'grass',
      landPolygon: poly,
      showSatelliteIn3D: false,
      updatedAt: new Date().toISOString(),
      room: { w, h, ceilingH: fenceH },
      groundImage: opts.groundImage || null,
      geoMeta: opts.geoMeta || null,
      snap: true,
      showDims: true,
      walls,
      items
    };
  }

  // === INTERIOR: APARTMENT / VILLA / OFFICE / BLANK ===
  const w = Math.max(2.5, +(opts.w || 5.0).toFixed(2));
  const h = Math.max(3.0, +(opts.h || 8.0).toFixed(2));
  const ch = Math.max(2.4, +(opts.ceilingH || 2.95).toFixed(2));
  const hasKitchen = Boolean(opts.hasKitchen);
  const windowSide = opts.windowSide || 'right'; // 'right' | 'left' | 'top' | 'none'
  const starterFurniture = Boolean(opts.starterFurniture);

  const walls = [
    { id: 'w-top',   name: 'دیوار بالا',  x1: 0, y1: 0, x2: w, y2: 0, thickness: 0.18, height: ch, color: '#f3f1ec' },
    { id: 'w-right', name: 'دیوار راست',  x1: w, y1: 0, x2: w, y2: h, thickness: 0.18, height: ch, color: '#f3f1ec' },
    { id: 'w-bot',   name: 'دیوار پایین', x1: 0, y1: h, x2: w, y2: h, thickness: 0.18, height: ch, color: '#f3f1ec' },
    { id: 'w-left',  name: 'دیوار چپ',    x1: 0, y1: 0, x2: 0, y2: hasKitchen ? +(h * 0.48).toFixed(2) : h, thickness: 0.18, height: ch, color: '#f3f1ec' }
  ];

  const items = [];

  if (hasKitchen) {
    const kw = 3.0;
    const kh = Math.max(3.2, +(h * 0.45).toFixed(2));
    const ky1 = +(h - kh).toFixed(2);
    walls.push(
      { id: 'w-kit-top',  name: 'دیوار بالای آشپزخانه', x1: -kw, y1: ky1, x2: 0, y2: ky1, thickness: 0.16, height: ch, color: '#f3f1ec' },
      { id: 'w-kit-left', name: 'دیوار چپ آشپزخانه',    x1: -kw, y1: ky1, x2: -kw, y2: h, thickness: 0.16, height: ch, color: '#f3f1ec' },
      { id: 'w-kit-bot',  name: 'دیوار پایین آشپزخانه', x1: -kw, y1: h,   x2: 0,   y2: h, thickness: 0.16, height: ch, color: '#f3f1ec' }
    );
    items.push(
      { id: 'zone-kitchen', type: 'zone-kitchen', name: 'آشپزخانه', x: +(-kw / 2).toFixed(2), y: +(ky1 + kh / 2).toFixed(2), w: kw, h: kh, angle: 0, color: '#f3ede3', stroke: '#9c9282', visible: true, locked: true, z: -2 },
      { id: 'cab-stove', type: 'cabinet', name: 'کابینت گاز و سینک', x: +(-kw / 2).toFixed(2), y: +(h - 0.35).toFixed(2), w: +(kw - 0.15).toFixed(2), h: 0.65, angle: 0, color: '#d8cfc0', stroke: '#8c7d6b', visible: true, locked: false, z: 1 },
      { id: 'island', type: 'island', name: 'جزیره آشپزخانه', x: -0.35, y: +(ky1 + kh * 0.48).toFixed(2), w: 0.90, h: Math.min(3.2, +(kh * 0.62).toFixed(2)), angle: 0, color: '#b47b4e', stroke: '#7a4f2d', visible: true, locked: false, z: 2 }
    );
  }

  if (windowSide === 'right') {
    items.push({ id: 'win-1', type: 'window-terrace', name: 'پنجره قدی', x: w, y: +(h * 0.45).toFixed(2), w: 0.18, h: Math.min(4.5, +(h * 0.5).toFixed(1)), angle: 0, color: '#0ea5e9', stroke: '#0369a1', visible: true, locked: false, z: 4 });
  } else if (windowSide === 'left' && !hasKitchen) {
    items.push({ id: 'win-1', type: 'window-terrace', name: 'پنجره قدی', x: 0, y: +(h * 0.45).toFixed(2), w: 0.18, h: Math.min(4.5, +(h * 0.5).toFixed(1)), angle: 0, color: '#0ea5e9', stroke: '#0369a1', visible: true, locked: false, z: 4 });
  } else if (windowSide === 'top') {
    items.push({ id: 'win-1', type: 'window-terrace', name: 'پنجره قدی', x: +(w / 2).toFixed(2), y: 0, w: Math.min(3.8, +(w * 0.65).toFixed(1)), h: 0.18, angle: 0, color: '#0ea5e9', stroke: '#0369a1', visible: true, locked: false, z: 4 });
  }

  if (starterFurniture) {
    const cx = +(w / 2).toFixed(2);
    const cy = +(h * 0.62).toFixed(2);
    const rw = Math.min(2.5, Math.max(1.6, +(w - 1.8).toFixed(1)));
    const rh = Math.min(3.5, Math.max(2.2, +(h * 0.36).toFixed(1)));
    items.push(
      { id: 'rug-main', type: 'rug', name: 'فرش نشیمن', x: cx, y: cy, w: rw, h: rh, angle: 0, color: '#ebe4d4', stroke: '#9b8d70', rugStyle: 'vintage-sage', visible: true, locked: false, z: 0 },
      { id: 'tv-1', type: 'tv', name: 'میز تلویزیون', x: cx, y: +(h - 0.32).toFixed(2), w: Math.min(2.2, +(w * 0.45).toFixed(1)), h: 0.45, angle: 0, color: '#8c5a36', stroke: '#54351e', visible: true, locked: false, z: 2 },
      { id: 'sofa-1', type: 'sofa', name: 'کاناپه ۳ نفره', x: cx, y: +(cy - rh / 2 - 0.35).toFixed(2), w: Math.min(2.25, +(w * 0.52).toFixed(1)), h: 0.92, angle: 0, color: '#f4f0e6', stroke: '#8c8070', visible: true, locked: false, z: 2 },
      { id: 'coffee-1', type: 'coffee', name: 'میز وسط', x: cx, y: cy, w: 1.10, h: 0.75, angle: 0, color: '#c85a32', stroke: '#7a3b1e', visible: true, locked: false, z: 3 }
    );
  }

  return {
    id: 'proj-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    name,
    spaceType,
    updatedAt: new Date().toISOString(),
    room: { w, h, ceilingH: ch },
    snap: true,
    showDims: true,
    walls,
    items
  };
}

export const TEMPLATES = {
  // Living Room
  'sofa-console':   { type: 'sofa-console', name: 'کاناپه کنسول‌دار', w: 0.92, h: 2.75, color: '#f4f0e6', stroke: '#8c8070', z: 2 },
  'sofa':           { type: 'sofa', name: 'کاناپه ۳ نفره', w: 2.25, h: 0.92, color: '#f4f0e6', stroke: '#8c8070', z: 2 },
  'sofa-l':         { type: 'sofa-l', name: 'کاناپه ال‌شکل', w: 2.65, h: 1.85, color: '#f4f0e6', stroke: '#8c8070', z: 2 },
  'armchair':       { type: 'armchair', name: 'تک‌نفره آجری', w: 0.80, h: 0.80, color: '#d4653f', stroke: '#8e3b1f', z: 3 },
  'coffee':         { type: 'coffee', name: 'میز وسط دوتکه', w: 1.15, h: 0.80, color: '#c85a32', stroke: '#7a3b1e', z: 3 },
  'tv':             { type: 'tv', name: 'میز تلویزیون', w: 2.20, h: 0.45, color: '#8c5a36', stroke: '#54351e', z: 2 },
  'fireplace':      { type: 'fireplace', name: 'شومینه مدرن', w: 1.45, h: 0.42, color: '#272c35', stroke: '#111827', z: 2 },
  'bookshelf':      { type: 'bookshelf', name: 'کتابخانه', w: 1.35, h: 0.36, color: '#8c5a36', stroke: '#54351e', z: 2 },
  // Kitchen & Dining
  'dining':         { type: 'dining', name: 'ناهارخوری ۸ نفره', w: 2.35, h: 1.05, color: '#9c6840', stroke: '#664022', z: 2 },
  'island':         { type: 'island', name: 'جزیره آشپزخانه', w: 0.90, h: 2.80, color: '#b47b4e', stroke: '#7a4f2d', z: 2 },
  'stool':          { type: 'stool', name: 'صندلی جزیره', w: 0.44, h: 0.44, color: '#d4653f', stroke: '#8e3b1f', z: 3 },
  'cabinet':        { type: 'cabinet', name: 'کابینت', w: 2.40, h: 0.62, color: '#d8cfc0', stroke: '#8c7d6b', z: 1 },
  'fridge':         { type: 'fridge', name: 'یخچال ساید', w: 0.92, h: 0.72, color: '#94a3b8', stroke: '#475569', z: 2 },
  // Bedroom, Office & Bath
  'bed':            { type: 'bed', name: 'تخت دونفره', w: 1.80, h: 2.10, color: '#f1ede4', stroke: '#8c8070', z: 2 },
  'bed-single':     { type: 'bed-single', name: 'تخت تک‌نفره', w: 1.15, h: 2.00, color: '#f1ede4', stroke: '#8c8070', z: 2 },
  'wardrobe':       { type: 'wardrobe', name: 'کمد دیواری', w: 1.80, h: 0.60, color: '#dfd6c7', stroke: '#8c7d6b', z: 2 },
  'desk':           { type: 'desk', name: 'میز کار و صندلی', w: 1.35, h: 0.70, color: '#a47047', stroke: '#664022', z: 2 },
  'vanity':         { type: 'vanity', name: 'روشویی و آینه', w: 0.90, h: 0.50, color: '#f1f5f9', stroke: '#64748b', z: 2 },
  'toilet':         { type: 'toilet', name: 'توالت فرنگی', w: 0.44, h: 0.64, color: '#f8fafc', stroke: '#64748b', z: 2 },
  'shower':         { type: 'shower', name: 'کابین دوش شیشه‌ای', w: 1.10, h: 1.10, color: '#cbd5e1', stroke: '#334155', z: 2 },
  // Decor & Lighting
  'console':        { type: 'console', name: 'کنسول / بوفه', w: 1.40, h: 0.42, color: '#a47047', stroke: '#664022', z: 2 },
  'plant':          { type: 'plant', name: 'گلدان طبیعی', w: 0.55, h: 0.55, color: '#4d7c5b', stroke: '#2c4f37', z: 3 },
  'lamp':           { type: 'lamp', name: 'آباژور ایستاده', w: 0.45, h: 0.45, color: '#f5eedc', stroke: '#b39a68', z: 3 },
  'mirror':         { type: 'mirror', name: 'آینه قدی', w: 0.75, h: 0.14, color: '#dbeafe', stroke: '#b48a3e', z: 3 },
  // Rugs
  'rug':            { type: 'rug', name: 'فرش اضافه', w: 2.00, h: 3.00, color: '#ebe4d4', stroke: '#9b8d70', rugStyle: 'vintage-sage', z: 0 },
  'rug-dining':     { type: 'rug', name: 'فرش ناهارخوری', w: 3.00, h: 2.00, color: '#ebe4d4', stroke: '#9b8d70', rugStyle: 'ivory-minimal', z: 0, x: 2.5, y: 2.45 },
  // Architecture & Structure
  'zone-room':      { type: 'zone-room', name: 'اتاق خواب', w: 3.50, h: 4.00, color: '#eaedf0', stroke: '#334155', z: -2, x: -2.0, y: 2.2 },
  'zone-terrace':   { type: 'zone-terrace', name: 'تراس جدید', w: 1.50, h: 4.00, color: '#e6e2d8', stroke: '#7b7870', z: -2, x: 5.8, y: 8.0 },
  'column':         { type: 'column', name: 'ستون', w: 0.45, h: 0.45, color: '#2c3238', stroke: '#111827', z: 4 },
  'door':           { type: 'door', name: 'درب بازشو', w: 0.90, h: 0.90, color: '#8b5a2b', stroke: '#8b5a2b', z: 4 },
  'glass-door':     { type: 'glass-door', name: 'درب کشویی شیشه‌ای', w: 0.16, h: 1.15, color: '#1e293b', stroke: '#0f172a', z: 4 },
  'glass-wall':     { type: 'glass-wall', name: 'پارتیشن شیشه دودی', w: 0.08, h: 1.80, color: '#111827', stroke: '#0f172a', z: 4 },
  'window-terrace': { type: 'window-terrace', name: 'پنجره قدی', w: 0.18, h: 3.00, color: '#0ea5e9', stroke: '#0369a1', z: 4 },
  'window':         { type: 'window', name: 'پنجره عادی', w: 0.18, h: 2.00, color: '#38bdf8', stroke: '#0284c7', z: 4 },
  'radiator':       { type: 'radiator', name: 'رادیاتور', w: 1.20, h: 0.16, color: '#f8fafc', stroke: '#94a3b8', z: 3 },
  'label':          { type: 'label', name: 'متن دلخواه', w: 1.60, h: 0.55, color: '#94a3b8', stroke: '#64748b', z: 5 },
  // Garden & Landscape items
  'pool':           { type: 'pool', name: 'استخر', w: 4.0, h: 8.0, color: '#38bdf8', stroke: '#0284c7', z: 1 },
  'gazebo':         { type: 'gazebo', name: 'آلاچیق', w: 3.5, h: 3.5, color: '#b47b4e', stroke: '#6b4423', z: 2 },
  'tree':           { type: 'tree', name: 'درخت باغی', w: 2.4, h: 2.4, color: '#2f6f44', stroke: '#1b4328', z: 3 },
  'villa':          { type: 'villa', name: 'بنای ویلا', w: 8.0, h: 6.0, color: '#efe9df', stroke: '#7c6f60', z: 2 },
  'path':           { type: 'path', name: 'مسیر سنگفرش', w: 1.6, h: 5.0, color: '#d6cfc2', stroke: '#948b7c', z: 0 },
  'bbq':            { type: 'bbq', name: 'باربیکیو / آتشکده', w: 1.50, h: 0.70, color: '#334155', stroke: '#0f172a', z: 2 }
};

// Base64 UTF-8 URL Share Codec (works offline / zero-server too!)
export function encodePlanToHash(plan) {
  const json = JSON.stringify(plan);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach(b => bin += String.fromCharCode(b));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodePlanFromHash(hashStr) {
  let b64 = hashStr.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const json = new TextDecoder().decode(bytes);
  return JSON.parse(json);
}
