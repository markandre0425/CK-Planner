import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import {
  CALENDAR_FONT_LIST,
  CalendarFontConfig,
  CalendarFontGroup,
  CalendarFontSelection,
  getCalendarFontByClass,
} from '../utils/calendarFonts.js';
import type { UnitThemeConfig } from '../utils/calendarThemes.js';

interface FontPickerProps {
  selection: CalendarFontSelection;
  activeTheme: UnitThemeConfig;
  activeFont: CalendarFontConfig;
  onSelect: (next: CalendarFontSelection) => void;
}

const GROUPS: Array<{ key: Exclude<CalendarFontGroup, 'auto'>; heading: string }> = [
  { key: 'serif', heading: 'Editorial Serif' },
  { key: 'sans', heading: 'Modern Sans' },
  { key: 'handwritten', heading: 'Handwritten & Playful' },
  { key: 'mono', heading: 'Monospace' },
];

export const FontPicker: React.FC<FontPickerProps> = ({
  selection,
  activeTheme,
  activeFont,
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

  const themeDefaultFont = getCalendarFontByClass(activeTheme.fontClass);
  const triggerLabel =
    selection === 'auto' ? `Auto · ${activeFont.label}` : activeFont.label;

  return (
    <div className="relative" ref={anchorRef}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label={`Select Unit 4-224 heading font (${triggerLabel})`}
        onClick={() => setIsOpen((prev) => !prev)}
        className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-medium bg-[var(--unit-surface)] border-[var(--unit-border)] text-[var(--unit-fg)] hover:bg-[var(--unit-surface-muted)] transition-colors focus-visible:ring-2 ${activeTheme.focusRing}`}
      >
        <span
          aria-hidden="true"
          className={`text-sm leading-none px-1 py-0.5 rounded bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)] shrink-0 ${activeFont.cssClass}`}
        >
          Aa
        </span>
        <span className="truncate max-w-[130px] sm:max-w-[170px]">{triggerLabel}</span>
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
          aria-label="Unit 4-224 Heading Fonts"
          className="absolute right-0 mt-2 w-72 max-w-[88vw] max-h-[70vh] overflow-y-auto rounded-xl border border-[var(--unit-border)] bg-[var(--unit-surface)] text-[var(--unit-fg)] shadow-2xl p-2.5 z-50 space-y-2.5"
        >
          <div className="space-y-1">
            <div className="text-[11px] font-medium px-2 text-[var(--unit-muted)]">
              Dynamic
            </div>
            <button
              type="button"
              role="option"
              aria-selected={selection === 'auto'}
              onClick={() => {
                onSelect('auto');
                setIsOpen(false);
              }}
              className={`w-full text-left px-2 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 transition-colors focus-visible:ring-2 ${
                activeTheme.focusRing
              } ${
                selection === 'auto'
                  ? 'bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)]'
                  : 'hover:bg-[var(--unit-surface-muted)] text-[var(--unit-fg)]'
              }`}
            >
              <span className="truncate">Auto · {themeDefaultFont.label}</span>
              {selection === 'auto' && (
                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
            </button>
          </div>

          {GROUPS.map((group) => {
            const items = CALENDAR_FONT_LIST.filter((font) => font.group === group.key);
            if (items.length === 0) return null;
            return (
              <div key={group.key} className="space-y-0.5">
                <div className="text-[11px] font-medium px-2 text-[var(--unit-muted)]">
                  {group.heading}
                </div>
                <div className="space-y-0.5">
                  {items.map((font) => {
                    const isSelected = selection === font.id;
                    return (
                      <button
                        key={font.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onSelect(font.id);
                          setIsOpen(false);
                        }}
                        className={`w-full text-left px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 transition-colors focus-visible:ring-2 ${
                          activeTheme.focusRing
                        } ${
                          isSelected
                            ? 'bg-[var(--unit-accent-soft)] text-[var(--unit-accent-text)]'
                            : 'hover:bg-[var(--unit-surface-muted)] text-[var(--unit-fg)]'
                        }`}
                      >
                        <span className={`text-base leading-none truncate ${font.cssClass}`}>
                          {font.label}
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
