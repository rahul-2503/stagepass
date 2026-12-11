import React from 'react';
import { ArrowRight } from 'lucide-react';

const CATEGORIES = [
  {
    num: '01.',
    key: 'concert',
    title: 'Live Concerts',
    desc: 'Stadium tours, acoustic evenings, and live music nights with instant seat sync.',
  },
  {
    num: '02.',
    key: 'conference',
    title: 'Tech Conferences',
    desc: 'Developer summits, workshops, and keynote passes locked at booking-time price.',
  },
  {
    num: '03.',
    key: 'sports',
    title: 'Stadium Sports',
    desc: 'High-demand matches where simultaneous checkouts resolve accurately in milliseconds.',
  },
  {
    num: '04.',
    key: 'theatre',
    title: 'Stage & Theatre',
    desc: 'Intimate dramas, musicals, and showcases with venue timezone clarity.',
  },
];

export function CategoryStrip({ activeCategory, onSelectCategory }) {
  return (
    <section aria-label="Event categories" className="border-y border-[#EAE4DA] bg-white">
      <div className="mx-auto grid max-w-7xl divide-y divide-[#EAE4DA] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
        {CATEGORIES.map((cat) => {
          const isSelected = activeCategory.toLowerCase() === cat.key;
          return (
            <div
              key={cat.key}
              className={`group flex flex-col justify-between p-6 transition ${
                isSelected ? 'bg-[#F7F4EF]' : 'bg-white hover:bg-[#F7F4EF]/60'
              }`}
            >
              <div>
                <span className="text-xs font-extrabold tracking-wider text-[#EE4D1E]">
                  {cat.num}
                </span>
                <h3 className="mt-2 text-lg font-bold tracking-tight text-[#171717]">
                  {cat.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#5C5B57]">{cat.desc}</p>
              </div>
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => onSelectCategory(isSelected ? '' : cat.key)}
                  className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                    isSelected
                      ? 'bg-[#171717] text-white'
                      : 'bg-[#EE4D1E] text-white group-hover:bg-[#D84014]'
                  }`}
                >
                  {isSelected ? 'Showing Category' : 'Explore'}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
