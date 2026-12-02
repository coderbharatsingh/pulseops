"use client";

import { CalendarDays, ChevronDown } from "lucide-react";
import { useState } from "react";
import { DateRange } from "react-date-range";
import { dateToIso, isoToLocalDate, quickRange } from "../lib/date-range.js";

const options = [
  { key: "today", label: "Today" },
  { key: "7", label: "Last 7 days" },
  { key: "15", label: "Last 15 days" },
  { key: "30", label: "Last 30 days" },
  { key: "custom", label: "Custom range" },
];

export function DateRangeFilter({ coverage, range, onChange }) {
  const [active, setActive] = useState("30");
  const [isOpen, setIsOpen] = useState(false);
  const [focusRange, setFocusRange] = useState([0, 0]);

  function chooseOption(option) {
    setActive(option.key);
    if (option.key === "custom") {
      setIsOpen((open) => !open);
      return;
    }
    setIsOpen(false);
    onChange(quickRange(option.key, coverage));
  }

  function changeCustomRange(selection) {
    const selected = selection.selection;
    if (!selected?.startDate || !selected?.endDate) return;
    const startDate = dateToIso(selected.startDate);
    const endDate = dateToIso(selected.endDate);
    onChange({ startDate, endDate });
    if (focusRange[1] === 1) setIsOpen(false);
  }

  return (
    <div className="date-filter-wrap">
      <div className="date-filter-label"><CalendarDays size={14} /> Date range</div>
      <div className="date-segments" role="radiogroup" aria-label="Date range">
        {options.map((option) => <button
          className={active === option.key ? "date-segment active" : "date-segment"}
          type="button"
          key={option.key}
          role="radio"
          aria-checked={active === option.key}
          onClick={() => chooseOption(option)}
        >{option.label}{option.key === "custom" && <ChevronDown size={13} />}</button>)}
      </div>
      <p className="selected-range">{range.startDate} – {range.endDate}</p>
      {active === "today" && (range.startDate < coverage.min || range.startDate > coverage.max) &&
        <p className="range-note">No source records exist for today; the snapshot ends on {coverage.max}.</p>}
      {isOpen && <div className="calendar-popover">
        <DateRange
          ranges={[{ startDate: isoToLocalDate(range.startDate), endDate: isoToLocalDate(range.endDate), key: "selection" }]}
          onChange={changeCustomRange}
          onRangeFocusChange={setFocusRange}
          minDate={isoToLocalDate(coverage.min)}
          maxDate={isoToLocalDate(coverage.max)}
          moveRangeOnFirstSelection={false}
          retainEndDateOnFirstSelection={false}
          rangeColors={["#526fd4"]}
          editableDateInputs
        />
      </div>}
    </div>
  );
}
