// First-run content. After that everything is edited in the studio, not here.
// Coordinates are pixels on the 1080x1920 output.
const PALETTES = [
  { id: 'white-gold', name: 'לבן וזהב', text: '#FFFFFF', accent: '#C9A84C' },
  { id: 'gold', name: 'זהב', text: '#E8C96A', accent: '#C9A84C' },
  { id: 'white', name: 'לבן', text: '#FFFFFF', accent: '#FFFFFF' },
  { id: 'champagne', name: 'שמפניה', text: '#F5EDD7', accent: '#D9C28A' },
  { id: 'rose', name: 'רוז', text: '#F8E4DC', accent: '#D9A08B' },
];
export const NEW_FONTS = ['story', 'romantic', 'flow', 'thin', 'bold', 'drawn', 'tall'];
export const FONTS_6 = ['fashion', 'french', 'drama', 'noble', 'personal', 'modern', 'retro', 'joy', 'sport', 'party', 'digital'];
const FONTS = ['classic', 'elegant', 'script', 'clean', 'soft', ...NEW_FONTS, ...FONTS_6];
const base = (o) => ({ fonts: FONTS, palettes: PALETTES, font: 'classic', palette: 'white-gold', asset: null, photo: null, ornament: null, ...o });
const names = (size, lines = 2) => ({ role: 'names', size, lines });
const initials = (size) => ({ role: 'initials', size, lines: 1 });
const date = (size = 46, rule = true) => ({ role: 'date', size, lines: 1, rule });
const caption = (size = 38) => ({ role: 'caption', size, lines: 2 });
const inRing = (items) => ({ x: 540, w: 330, h: 320, y: 1535, anchor: 'middle', align: 'center', items });
const ringTemplate = (id, name, kind, more) => base({
  id, name, family: 'frame', view: [215, 1210, 650, 650], ornament: { kind, x: 540, y: 1535, size: 450 },
  arrangements: [
    { id: 'initials', name: 'ראשי תיבות', ...inRing([initials(128), date(42, false)]), below: { x: 540, w: 860, y: 1828, item: caption(36) } },
    { id: 'names', name: 'שמות מלאים', ...inRing([names(84), date(40, false)]), below: { x: 540, w: 860, y: 1828, item: caption(36) } },
  ],
  ...more,
});
const bottom = (o) => ({ x: 540, w: 920, h: 620, y: 1844, anchor: 'bottom', align: 'center', ...o });

export const TEMPLATES = [
  ringTemplate('gold-dust', 'זהב עדין', 'dust'),
  base({
    id: 'photo-center', name: 'התמונה שלכם', family: 'photo', view: [140, 1060, 800, 800],
    photo: { x: 270, y: 1130, w: 540, h: 570, shape: 'soft' },
    arrangements: [
      { id: 'center', name: 'שמות על התמונה', ...bottom({ items: [names(112), date(50), caption()] }) },
      { id: 'below', name: 'שמות מתחת', photo: { x: 290, y: 1030, w: 500, h: 540, shape: 'soft' }, ...bottom({ items: [names(100), date(48), caption()] }) },
    ],
  }),
  ringTemplate('leaves', 'עלים', 'leaves'),
  base({
    id: 'photo-side', name: 'תמונה וכיתוב', family: 'side', view: [40, 1100, 1000, 780],
    photo: { x: 48, y: 1230, w: 480, h: 626, shape: 'soft' },
    arrangements: [
      { id: 'left', name: 'תמונה משמאל', x: 775, w: 470, h: 520, y: 1570, anchor: 'middle', align: 'center', items: [names(96), date(44), caption(34)] },
      { id: 'right', name: 'תמונה מימין', photo: { x: 552, y: 1230, w: 480, h: 626, shape: 'soft' }, x: 305, w: 470, h: 520, y: 1570, anchor: 'middle', align: 'center', items: [names(96), date(44), caption(34)] },
    ],
  }),
  base({
    id: 'medallion', name: 'מדליון', family: 'photo', view: [140, 1060, 800, 800],
    photo: { x: 340, y: 1200, w: 400, h: 400, shape: 'circle' },
    arrangements: [
      { id: 'two', name: 'שם בכל שורה', ...bottom({ h: 210, items: [names(92), date(44), caption(34)] }) },
      { id: 'date', name: 'ראשי תיבות', ...bottom({ h: 210, items: [initials(104), date(44), caption(34)] }) },
    ],
  }),
  base({
    id: 'rings', name: 'טבעות', family: 'frame', view: [140, 1400, 800, 480],
    arrangements: [
      { id: 'center', name: 'שורה אחת', ...bottom({ items: [{ role: 'rings', size: 150 }, names(104, 1), date(48), caption()] }) },
      { id: 'two', name: 'שתי שורות', ...bottom({ items: [{ role: 'rings', size: 150 }, { role: 'names', size: 112, lines: 2, split: true }, date(48), caption()] }) },
    ],
  }),
  base({
    id: 'minimal', name: 'מינימליסטי', family: 'frame', view: [140, 1400, 800, 480],
    arrangements: [
      { id: 'center', name: 'מרכז', ...bottom({ items: [names(112), date(50), caption()] }) },
      { id: 'right', name: 'צד ימין', ...bottom({ x: 980, align: 'right', items: [names(104), date(48, false), caption()] }) },
      { id: 'left', name: 'צד שמאל', ...bottom({ x: 80, align: 'left', items: [names(104), date(48, false), caption()] }) },
    ],
  }),
  base({
    id: 'border', name: 'מסגרת מלאה', family: 'frame', view: [20, 1080, 1040, 820], font: 'elegant',
    ornament: { kind: 'border', x: 540, y: 960, size: 1000 },
    arrangements: [
      { id: 'center', name: 'שמות מלאים', ...bottom({ w: 840, y: 1800, items: [names(96), date(46), caption()] }) },
      { id: 'initials', name: 'ראשי תיבות', ...bottom({ w: 840, y: 1800, items: [initials(130), date(46), caption()] }) },
    ],
  }),
];

// Added later. Existing studios get these once, next to whatever the owner has already changed.
export const MORE = [
  ringTemplate('flowers', 'זר פרחים', 'flowers', { font: 'romantic', palette: 'rose' }),
  base({
    id: 'photo-arch', name: 'חלון קשת', family: 'photo', view: [140, 1000, 800, 870], font: 'story',
    photo: { x: 350, y: 1080, w: 380, h: 510, shape: 'arch' },
    arrangements: [
      { id: 'names', name: 'שמות מלאים', ...bottom({ h: 230, items: [names(92, 1), date(44), caption(34)] }) },
      { id: 'initials', name: 'ראשי תיבות', ...bottom({ h: 230, items: [initials(104), date(44), caption(34)] }) },
    ],
  }),
  base({
    id: 'heart', name: 'לב זהב', family: 'frame', view: [190, 1190, 700, 690], ornament: { kind: 'heart', x: 540, y: 1525, size: 540 }, font: 'flow',
    arrangements: [
      { id: 'initials', name: 'ראשי תיבות', ...inRing([initials(116), date(40, false)]), y: 1500, below: { x: 540, w: 860, y: 1838, item: caption(36) } },
      { id: 'names', name: 'שמות מלאים', ...inRing([names(76), date(38, false)]), y: 1518, below: { x: 540, w: 860, y: 1838, item: caption(36) } },
    ],
  }),
  ringTemplate('geometric', 'גאומטרי', 'geometric', { font: 'thin' }),
  base({
    id: 'deco', name: 'ארט דקו', family: 'frame', view: [90, 1230, 900, 660], ornament: { kind: 'deco', x: 540, y: 1560, size: 800 }, font: 'elegant', palette: 'gold',
    arrangements: [
      { id: 'names', name: 'שמות מלאים', x: 540, w: 620, h: 350, y: 1560, anchor: 'middle', align: 'center', items: [names(104), date(48), caption(36)] },
      { id: 'initials', name: 'ראשי תיבות', x: 540, w: 620, h: 350, y: 1560, anchor: 'middle', align: 'center', items: [initials(150), date(48), caption(36)] },
    ],
  }),
  ringTemplate('stars', 'כוכבים', 'stars', { font: 'drawn' }),
  base({
    id: 'photo-frame', name: 'תמונה ממוסגרת', family: 'photo', view: [140, 1000, 800, 870], font: 'flow',
    photo: { x: 330, y: 1090, w: 420, h: 500, shape: 'rect' },
    arrangements: [
      { id: 'names', name: 'שמות מלאים', ...bottom({ h: 230, items: [names(92, 1), date(44), caption(34)] }) },
      { id: 'initials', name: 'ראשי תיבות', ...bottom({ h: 230, items: [initials(104), date(44), caption(34)] }) },
    ],
  }),
  base({
    id: 'corners', name: 'פינות פרחים', family: 'frame', view: [20, 1080, 1040, 820], font: 'romantic', palette: 'champagne', ornament: { kind: 'corners', x: 540, y: 960, size: 1000 },
    arrangements: [
      { id: 'center', name: 'שמות מלאים', ...bottom({ x: 580, w: 680, y: 1810, items: [names(104), date(46, false), caption()] }) },
      { id: 'initials', name: 'ראשי תיבות', ...bottom({ x: 580, w: 680, y: 1810, items: [initials(130), date(46, false), caption()] }) },
    ],
  }),
];

// Soundtracks of videos that are already on the public site. They stay hidden
// from customers until the owner types the song name and turns them on.
export const SONGS = [
  { url: '/videos/event-31-12.mp4', note: 'הסרטון "אירוע — אווירת 360" בגלריה' },
  { url: '/videos/event-booth-party.mp4', note: 'הסרטון "אירוע — עמדה ורחבה" בגלריה' },
  { url: '/videos/party-reel.mp4', note: 'סרטון המסיבה בגלריה (party-reel)' },
  { url: '/videos/wedding-four-seasons.mp4', note: 'סרטון החתונה בגלריה (four-seasons)' },
  { url: '/videos/package-vip-360.mp4', note: 'סרטון חבילת VIP 360' },
  { url: '/videos/package-classic-360.mp4', note: 'סרטון חבילת Classic 360' },
];

export const SETTINGS = {
  logo: { fileId: 'dk-logo', x: 540, y: 165, w: 250 },
  demo: { fileId: 'dk-demo' },
  message: 'היי {names}! 🎉\nהכנו לכם עמוד אישי לבחירת השיר והעיצוב של סרטוני ה-360 באירוע שלכם:\n{link}\n\nהקישור אישי, אז כדאי לא להעביר אותו הלאה. הכל נשמר אוטומטית ואפשר לחזור בכל רגע.\nKasa Events',
};
