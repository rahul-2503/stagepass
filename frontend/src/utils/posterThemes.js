export const CATEGORY_THEMES = {
  concert: {
    image: '/images/concert-editorial.jpg',
    roman: 'I',
    houseLabel: 'Symphonies & Acoustics',
    editionCode: 'COLLECTION I',
    accentBg: 'bg-[#0F0F0F]',
    accentText: 'text-[#FAF9F6]',
  },
  conference: {
    image: '/images/conference-editorial.jpg',
    roman: 'II',
    houseLabel: 'Salons & Summits',
    editionCode: 'COLLECTION II',
    accentBg: 'bg-[#1D1C19]',
    accentText: 'text-[#FAF9F6]',
  },
  sports: {
    image: '/images/sports-editorial.jpg',
    roman: 'III',
    houseLabel: 'Arena Premieres',
    editionCode: 'COLLECTION III',
    accentBg: 'bg-[#14171C]',
    accentText: 'text-[#FAF9F6]',
  },
  theatre: {
    image: '/images/theatre-editorial.jpg',
    roman: 'IV',
    houseLabel: 'Dramaturgy & Stage',
    editionCode: 'COLLECTION IV',
    accentBg: 'bg-[#211316]',
    accentText: 'text-[#FAF9F6]',
  },
  default: {
    image: '/images/hero-atelier.jpg',
    roman: '00',
    houseLabel: 'Curated Season',
    editionCode: 'ATELIER',
    accentBg: 'bg-[#0F0F0F]',
    accentText: 'text-[#FAF9F6]',
  },
};

export function getCategoryTheme(category) {
  const key = String(category || '').toLowerCase();
  return CATEGORY_THEMES[key] ?? CATEGORY_THEMES.default;
}
