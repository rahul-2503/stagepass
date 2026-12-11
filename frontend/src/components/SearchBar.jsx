import React from 'react';
import { RefreshCw, RotateCcw, Search } from 'lucide-react';

const TIME_ZONES = [
  { value: 'Asia/Kolkata', label: 'IST (Asia/Kolkata)' },
  { value: 'UTC', label: 'UTC' },
  { value: 'America/Los_Angeles', label: 'PT (America/Los_Angeles)' },
  { value: 'Europe/London', label: 'UK (Europe/London)' },
];

export function SearchBar({ filters, onChange, onSubmit, onReset, loading }) {
  const update = (field) => (e) => {
    onChange({ ...filters, [field]: e.target.value });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="rounded-2xl border border-[#EAE4DA] bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAE4DA] pb-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#EE4D1E]">
            Live Catalogue Search
          </p>
          <h2 className="text-xl font-extrabold tracking-tight text-[#171717]">
            Find upcoming events across venues
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE4DA] bg-[#F7F4EF] px-4 py-2 text-xs font-semibold text-[#171717] transition hover:border-[#171717]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#EE4D1E] px-5 py-2 text-xs font-bold text-white transition hover:bg-[#D84014] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Refreshing...' : 'Apply & Refresh'}
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label htmlFor="filter-name" className="block text-[11px] font-semibold text-[#5C5B57]">
            Event Name
          </label>
          <div className="relative mt-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[#5C5B57]" />
            <input
              id="filter-name"
              type="text"
              value={filters.name}
              onChange={update('name')}
              placeholder="Arijit, Summit, T20..."
              className="w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 py-2 pl-8 pr-3 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="filter-venue" className="block text-[11px] font-semibold text-[#5C5B57]">
            Venue / City
          </label>
          <input
            id="filter-venue"
            type="text"
            value={filters.venue}
            onChange={update('venue')}
            placeholder="Mumbai, Bengaluru..."
            className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="filter-category" className="block text-[11px] font-semibold text-[#5C5B57]">
            Category
          </label>
          <select
            id="filter-category"
            value={filters.category}
            onChange={update('category')}
            className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
          >
            <option value="">All Categories</option>
            <option value="concert">Concert</option>
            <option value="conference">Conference</option>
            <option value="sports">Sports</option>
            <option value="theatre">Theatre</option>
          </select>
        </div>

        <div>
          <label htmlFor="filter-tz" className="block text-[11px] font-semibold text-[#5C5B57]">
            Date Filter Time Zone
          </label>
          <select
            id="filter-tz"
            value={filters.timeZone}
            onChange={update('timeZone')}
            className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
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
            className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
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
            className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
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
            className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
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
            className="mt-1 w-full rounded-xl border border-[#EAE4DA] bg-[#F7F4EF]/50 px-3 py-2 text-xs text-[#171717] focus:border-[#1E88C7] focus:bg-white focus:outline-none"
          />
        </div>
      </div>
    </form>
  );
}
