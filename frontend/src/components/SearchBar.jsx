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
      className="border border-[#E4DFD6] bg-white/80 p-5 backdrop-blur-sm sm:p-7"
    >
      <div className="grid gap-5 md:grid-cols-12 md:items-end">
        <div className="md:col-span-4">
          <label
            htmlFor="filter-name"
            className="block text-[10px] font-medium uppercase tracking-[0.22em] text-[#7A756D]"
          >
            Event Name
          </label>
          <div className="relative mt-1.5">
            <Search className="pointer-events-none absolute left-0 top-2.5 h-3.5 w-3.5 text-[#8E887E]" />
            <input
              id="filter-name"
              type="text"
              value={filters.name}
              onChange={update('name')}
              placeholder="Artist, recital, colloquium..."
              className="w-full border-0 border-b border-[#D6D0C6] bg-transparent py-2 pl-6 pr-2 text-xs font-medium text-[#0F0F0F] placeholder:text-[#A39E94] focus:border-[#0F0F0F] focus:outline-none"
            />
          </div>
        </div>

        <div className="md:col-span-3">
          <label
            htmlFor="filter-venue"
            className="block text-[10px] font-medium uppercase tracking-[0.22em] text-[#7A756D]"
          >
            Venue / City
          </label>
          <input
            id="filter-venue"
            type="text"
            value={filters.venue}
            onChange={update('venue')}
            placeholder="Mumbai, Bengaluru..."
            className="mt-1.5 w-full border-0 border-b border-[#D6D0C6] bg-transparent py-2 text-xs font-medium text-[#0F0F0F] placeholder:text-[#A39E94] focus:border-[#0F0F0F] focus:outline-none"
          />
        </div>

        <div className="md:col-span-2">
          <label
            htmlFor="filter-category"
            className="block text-[10px] font-medium uppercase tracking-[0.22em] text-[#7A756D]"
          >
            Category
          </label>
          <select
            id="filter-category"
            value={filters.category}
            onChange={update('category')}
            className="mt-1.5 w-full border-0 border-b border-[#D6D0C6] bg-transparent py-2 text-xs font-medium text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
          >
            <option value="">All Categories</option>
            <option value="concert">Concert</option>
            <option value="conference">Conference</option>
            <option value="sports">Sports</option>
            <option value="theatre">Theatre</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 md:col-span-3 md:justify-end">
          <button
            type="button"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 border border-[#D6D0C6] px-3.5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#0F0F0F] transition hover:border-[#0F0F0F]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
          </button>

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1 border border-transparent px-2.5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7A756D] transition hover:text-[#0F0F0F]"
            title="Reset all filters"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>

          <button
            type="submit"
            disabled={loading}
            style={{ '--atelier-fill': '#B89B5E' }}
            className="btn-atelier inline-flex items-center gap-2 bg-[#0F0F0F] px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-[#FAF9F6] hover:text-[#0F0F0F] disabled:opacity-60"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Syncing' : 'Search'}
          </button>
        </div>
      </div>

      {/* Refine Date, Time Zone, and Price Boundaries */}
      <div
        className={`${
          showAdvanced ? 'mt-6 grid border-t border-[#E4DFD6] pt-5' : 'hidden'
        } gap-4 sm:grid-cols-2 lg:grid-cols-5`}
      >
        <div>
          <label
            htmlFor="filter-tz"
            className="block text-[10px] font-medium uppercase tracking-[0.18em] text-[#7A756D]"
          >
            Date Filter Time Zone
          </label>
          <select
            id="filter-tz"
            value={filters.timeZone}
            onChange={update('timeZone')}
            className="mt-1.5 w-full border-0 border-b border-[#D6D0C6] bg-transparent py-2 text-xs text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
          >
            {TIME_ZONES.map((tz) => (
              <option key={tz.value} value={tz.value}>
                {tz.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-start"
            className="block text-[10px] font-medium uppercase tracking-[0.18em] text-[#7A756D]"
          >
            Start Date
          </label>
          <input
            id="filter-start"
            type="date"
            value={filters.startDate}
            onChange={update('startDate')}
            className="mt-1.5 w-full border-0 border-b border-[#D6D0C6] bg-transparent py-2 text-xs text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="filter-end"
            className="block text-[10px] font-medium uppercase tracking-[0.18em] text-[#7A756D]"
          >
            End Date
          </label>
          <input
            id="filter-end"
            type="date"
            value={filters.endDate}
            onChange={update('endDate')}
            className="mt-1.5 w-full border-0 border-b border-[#D6D0C6] bg-transparent py-2 text-xs text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="filter-min-price"
            className="block text-[10px] font-medium uppercase tracking-[0.18em] text-[#7A756D]"
          >
            Min Price (₹)
          </label>
          <input
            id="filter-min-price"
            type="number"
            min="0"
            value={filters.minPrice}
            onChange={update('minPrice')}
            placeholder="0"
            className="mt-1.5 w-full border-0 border-b border-[#D6D0C6] bg-transparent py-2 text-xs text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="filter-max-price"
            className="block text-[10px] font-medium uppercase tracking-[0.18em] text-[#7A756D]"
          >
            Max Price (₹)
          </label>
          <input
            id="filter-max-price"
            type="number"
            min="0"
            value={filters.maxPrice}
            onChange={update('maxPrice')}
            placeholder="Any"
            className="mt-1.5 w-full border-0 border-b border-[#D6D0C6] bg-transparent py-2 text-xs text-[#0F0F0F] focus:border-[#0F0F0F] focus:outline-none"
          />
        </div>
      </div>
    </form>
  );
}
