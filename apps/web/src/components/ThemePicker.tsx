import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import {
  CALENDAR_THEME_OPTIONS,
  CalendarThemeGroup,
  CalendarThemeSelection,
  UnitThemeConfig,
} from '../utils/calendarThemes.js';

interface ThemePickerProps {
  selection: CalendarThemeSelection;
  activeTheme: UnitThemeConfig;
  onSelect: (next: CalendarThemeSelection) => void;
}

const GROUPS: Array<{ key: CalendarThemeGroup; heading: string }> = [
  { key: 'auto', heading: 'Dynamic' },
  { key: 'aesthetic', heading: 'Aesthetic Spreads' },
  { key: 'seasonal', heading: 'PH & Worldwide Seasonal' },
];

export const ThemePicker: React.FC<ThemePickerProps> = ({
  selection,
  activeTheme,
  onSelect,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  const currentOpt = CALENDAR_THEME_OPTIONS.find((opt) => opt.value === selection);
  const activeSwatches = currentOpt?.swatches || activeTheme.swatches;
  const triggerLabel =
    selection === 'auto' ? `Auto · ${activeTheme.label}` : activeTheme.label;

  return (
    <div className="relative" ref={anchorRef}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`Select Unit 4-224 theme (${triggerLabel})`}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-medium bg-[var(--unit-surface)] border-[var(--unit-border)] text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors focus-visible:ring-2 ${activeTheme.focusRing}`}
      >
        <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
          {activeSwatches.map((hex, idx) => (
            <span
              key={idx}
              className="w-2.5 h-3.5 rounded-sm border border-black/25"
              style={{ backgroundColor: hex }}
            />
          ))}
        </span>
        <span className="truncate max-w-[150px] sm:max-w-[190px]">{triggerLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 opacity-70 shrink-0 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          aria-label="Unit 4-224 Themes"
          className="absolute right-0 mt-2 w-72 max-w-[88vw] max-h-[70vh] overflow-y-auto rounded-xl border border-[var(--unit-border)] bg-[var(--unit-surface)] text-[var(--unit-fg)] shadow-2xl p-2.5 z-50 space-y-2.5"
        >
          {GROUPS.map((group) => {
            const items = CALENDAR_THEME_OPTIONS.filter((opt) => opt.group === group.key);
            if (items.length === 0) return null;
            return (
              <div key={group.key} className="space-y-1">
                <div className="text-[11px] font-medium px-2 text-[var(--unit-muted)]">
                  {group.heading}
                </div>
                <div className="space-y-0.5">
                  {items.map((opt) => {
                    const isSelected = selection === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onSelect(opt.value);
                          setIsOpen(false);
                        }}
                        className={`w-full text-left px-2 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors focus-visible:ring-2 ${
                          activeTheme.focusRing
                        } ${
                          isSelected
                            ? 'bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)]'
                            : 'hover:bg-[var(--unit-surface-muted)] text-[var(--unit-fg)]'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
                            {opt.swatches.map((hex, idx) => (
                              <span
                                key={idx}
                                className="w-2.5 h-3.5 rounded-sm border border-black/25"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </span>
                          <span className="truncate">{opt.label}</span>
                        </span>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
