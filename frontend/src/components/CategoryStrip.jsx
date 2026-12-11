import React from 'react';
import { ArrowRight } from 'lucide-react';
import { CATEGORY_THEMES } from '../utils/posterThemes';

const CATEGORIES = [
  { key: 'concert', num: '01', title: 'Concerts', tagline: 'Philharmonic & acoustic nights' },
  { key: 'conference', num: '02', title: 'Conferences', tagline: 'Architectural salons & summits' },
  { key: 'sports', num: '03', title: 'Sports', tagline: 'Floodlit stadium premieres' },
  { key: 'theatre', num: '04', title: 'Theatre', tagline: 'Modern stage & dramaturgy' },
];

export function CategoryStrip({ activeCategory, onSelectCategory }) {
  return (
    <section aria-label="Event categories" className="border-y border-[#E4DFD6] bg-[#FAF9F6]">
      <div className="mx-auto grid max-w-7xl grid-cols-2 divide-y divide-[#E4DFD6] sm:divide-y-0 sm:divide-x lg:grid-cols-4">
        {CATEGORIES.map((cat) => {
          const theme = CATEGORY_THEMES[cat.key];
          const isSelected = activeCategory.toLowerCase() === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              onClick={() => onSelectCategory(isSelected ? '' : cat.key)}
              className={`group relative flex items-center justify-between px-6 py-5 text-left transition duration-300 ${
                isSelected ? 'bg-[#0F0F0F] text-[#FAF9F6]' : 'bg-[#FAF9F6] text-[#0F0F0F] hover:bg-[#F2EFE9]'
              }`}
            >
              <div>
                <p
                  className={`text-[10px] font-medium uppercase tracking-[0.24em] ${
                    isSelected ? 'text-[#C5A869]' : 'text-[#8E887E]'
                  }`}
                >
                  {theme.roman} · {cat.title}
                </p>
                <p className="font-serif mt-1.5 text-lg font-normal leading-snug">
                  {cat.tagline}
                </p>
              </div>

              <ArrowRight
                className={`h-4 w-4 shrink-0 transition-transform duration-300 group-hover:translate-x-1 ${
                  isSelected ? 'text-[#C5A869]' : 'text-[#6B6760]'
                }`}
              />

              <span
                className={`absolute bottom-0 left-0 h-[2px] bg-[#C5A869] transition-all duration-300 ${
                  isSelected ? 'w-full' : 'w-0 group-hover:w-full'
                }`}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
}
