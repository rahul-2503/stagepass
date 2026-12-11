import React from 'react';
import { ArrowRight } from 'lucide-react';
import { CATEGORY_THEMES } from '../utils/posterThemes';

const CATEGORIES = [
  { key: 'concert', num: '01', title: 'Concerts', tagline: 'Arena tours & acoustic nights' },
  { key: 'conference', num: '02', title: 'Conferences', tagline: 'Tech summits & workshops' },
  { key: 'sports', num: '03', title: 'Sports', tagline: 'Live stadium showdowns' },
  { key: 'theatre', num: '04', title: 'Theatre', tagline: 'Modern drama & stage craft' },
];

export function CategoryStrip({ activeCategory, onSelectCategory }) {
  return (
    <section aria-label="Event categories" className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {CATEGORIES.map((cat) => {
          const theme = CATEGORY_THEMES[cat.key];
          const isSelected = activeCategory.toLowerCase() === cat.key;
          return (
            <button
              key={cat.key}
              type="button"
              onClick={() => onSelectCategory(isSelected ? '' : cat.key)}
              className={`group flex items-center justify-between rounded-2xl p-4 text-left transition duration-200 hover:-translate-y-0.5 ${theme.bg} ${theme.text} ${
                isSelected ? 'ring-4 ring-[#141413] ring-offset-2 ring-offset-[#F4F1EA]' : 'shadow-sm'
              }`}
            >
              <div>
                <span className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${theme.accentTag}`}>
                  {cat.num} · {cat.title}
                </span>
                <p className="font-display mt-2 text-sm font-bold leading-snug sm:text-base">
                  {cat.tagline}
                </p>
              </div>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition group-hover:translate-x-0.5 ${theme.tagBg}`}>
                <ArrowRight className="h-4 w-4" />
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
