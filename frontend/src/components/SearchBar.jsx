import React, { useState } from 'react';
import { RefreshCw, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';

const TIME_ZONES = [
  { value: 'Asia/Kolkata', label: 'IST (Asia/Kolkata)' },
  { value: 'UTC', label: 'UTC' },
  { value: 'America/Los_Angeles', label: 'PT (America/Los_Angeles)' },
  { value: 'Europe/London', label: 'UK (Europe/London)' },
];

export function SearchBar({ filters, onChange, onSubmit, onReset, loading }) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const update = (field) => (e) => {
    onChange({ ...filters, [field]: e.target.value });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="rounded-2xl border border-[#DED9CE] bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="grid gap-3 md:grid-cols-12 md:items-end">
        <div className="md:col-span-4">
          <label htmlFor="filter-name" className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5B57]">
            Event Name
          </label>
          <div className="relative mt-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#5C5B57]" />
            <input
              id="filter-name"
              type="text"
              value={filters.name}
              onChange={update('name')}
              placeholder="Search artist, team, summit..."
              className="w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 py-2 pl-9 pr-3 text-xs font-medium text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div className="md:col-span-3">
          <label htmlFor="filter-venue" className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5B57]">
            Venue / City
          </label>
          <input
            id="filter-venue"
            type="text"
            value={filters.venue}
            onChange={update('venue')}
            placeholder="Mumbai, Bengaluru..."
            className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs font-medium text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="md:col-span-2">
          <label htmlFor="filter-category" className="block text-[11px] font-bold uppercase tracking-wider text-[#5C5B57]">
            Category
          </label>
          <select
            id="filter-category"
            value={filters.category}
            onChange={update('category')}
            className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs font-medium text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
          >
            <option value="">All Categories</option>
            <option value="concert">Concert</option>
            <option value="conference">Conference</option>
            <option value="sports">Sports</option>
            <option value="theatre">Theatre</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 md:col-span-3 md:justify-end">
          <button
            type="button"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#DED9CE] bg-[#F4F1EA] px-3.5 py-2 text-xs font-bold text-[#141413] transition hover:border-[#141413]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
          </button>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-full border border-[#DED9CE] bg-white px-3 py-2 text-xs font-bold text-[#5C5B57] transition hover:text-[#141413]"
            title="Reset all filters"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#2D105A] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#EE4D1E] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Syncing' : 'Search'}
          </button>
        </div>
      </div>

      {/* Date, Time Zone, and Price Range Drawer */}
      <div className={`${showAdvanced ? 'mt-4 grid border-t border-[#DED9CE] pt-4' : 'hidden'} gap-3 sm:grid-cols-2 lg:grid-cols-5`}>
        <div>
          <label htmlFor="filter-tz" className="block text-[11px] font-semibold text-[#5C5B57]">
            Date Filter Time Zone
          </label>
          <select
            id="filter-tz"
            value={filters.timeZone}
            onChange={update('timeZone')}
            className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
          >
            {TIME_ZONES.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="filter-start" className="block text-[11px] font-semibold text-[#5C5B57]">
            Start Date
          </label>
          <input
            id="filter-start"
            type="date"
            value={filters.startDate}
            onChange={update('startDate')}
            className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="filter-end" className="block text-[11px] font-semibold text-[#5C5B57]">
            End Date
          </label>
          <input
            id="filter-end"
            type="date"
            value={filters.endDate}
            onChange={update('endDate')}
            className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="filter-min-price" className="block text-[11px] font-semibold text-[#5C5B57]">
            Min Price (₹)
          </label>
          <input
            id="filter-min-price"
            type="number"
            min="0"
            value={filters.minPrice}
            onChange={update('minPrice')}
            placeholder="0"
            className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="filter-max-price" className="block text-[11px] font-semibold text-[#5C5B57]">
            Max Price (₹)
          </label>
          <input
            id="filter-max-price"
            type="number"
            min="0"
            value={filters.maxPrice}
            onChange={update('maxPrice')}
            placeholder="5000"
            className="mt-1 w-full rounded-xl border border-[#DED9CE] bg-[#F4F1EA]/60 px-3 py-2 text-xs text-[#141413] focus:border-[#2D105A] focus:bg-white focus:outline-none"
          />
        </div>
      </div>
    </form>
  );
}
