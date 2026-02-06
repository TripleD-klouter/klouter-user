import { useState, useCallback, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface MultiSelectCalendarProps {
  selected: Date[];
  onSelect: (dates: Date[]) => void;
  disabled?: (date: Date) => boolean;
  className?: string;
}

const DAY_LABELS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function isToday(date: Date): boolean {
  return isSameDay(date, new Date());
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year: number, month: number): number {
  return new Date(year, month, 1).getDay();
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function MultiSelectCalendar({
  selected,
  onSelect,
  disabled,
  className,
}: MultiSelectCalendarProps) {
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());

  const prevMonth = useCallback(() => {
    setViewMonth((m) => {
      if (m === 0) {
        setViewYear((y) => y - 1);
        return 11;
      }
      return m - 1;
    });
  }, []);

  const nextMonth = useCallback(() => {
    setViewMonth((m) => {
      if (m === 11) {
        setViewYear((y) => y + 1);
        return 0;
      }
      return m + 1;
    });
  }, []);

  const toggleDate = useCallback(
    (date: Date) => {
      const exists = selected.some((d) => isSameDay(d, date));
      if (exists) {
        onSelect(selected.filter((d) => !isSameDay(d, date)));
      } else {
        onSelect([...selected, date]);
      }
    },
    [selected, onSelect]
  );

  const calendarDays = useMemo(() => {
    const daysInMonth = getDaysInMonth(viewYear, viewMonth);
    const firstDay = getFirstDayOfMonth(viewYear, viewMonth);
    const prevMonthDays = getDaysInMonth(
      viewMonth === 0 ? viewYear - 1 : viewYear,
      viewMonth === 0 ? 11 : viewMonth - 1
    );

    const days: { date: Date; isCurrentMonth: boolean }[] = [];

    for (let i = firstDay - 1; i >= 0; i--) {
      days.push({
        date: new Date(
          viewMonth === 0 ? viewYear - 1 : viewYear,
          viewMonth === 0 ? 11 : viewMonth - 1,
          prevMonthDays - i
        ),
        isCurrentMonth: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      days.push({
        date: new Date(viewYear, viewMonth, d),
        isCurrentMonth: true,
      });
    }

    const remaining = 7 - (days.length % 7);
    if (remaining < 7) {
      for (let d = 1; d <= remaining; d++) {
        days.push({
          date: new Date(
            viewMonth === 11 ? viewYear + 1 : viewYear,
            viewMonth === 11 ? 0 : viewMonth + 1,
            d
          ),
          isCurrentMonth: false,
        });
      }
    }

    return days;
  }, [viewYear, viewMonth]);

  return (
    <div className={cn("w-full select-none", className)}>
      <div className="flex items-center justify-between mb-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={prevMonth}
          aria-label="Previous month"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="text-sm font-medium text-foreground">
          {MONTH_NAMES[viewMonth]} {viewYear}
        </span>
        <Button
          variant="ghost"
          size="icon"
          onClick={nextMonth}
          aria-label="Next month"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-0">
        {DAY_LABELS.map((label) => (
          <div
            key={label}
            className="flex items-center justify-center h-9 text-xs font-medium text-muted-foreground"
          >
            {label}
          </div>
        ))}

        {calendarDays.map(({ date, isCurrentMonth }, idx) => {
          const isSelected = selected.some((d) => isSameDay(d, date));
          const isDisabled = disabled ? disabled(date) : false;
          const isTodayDate = isToday(date);

          return (
            <div key={idx} className="flex items-center justify-center p-0.5">
              <button
                type="button"
                disabled={isDisabled || !isCurrentMonth}
                onClick={() => {
                  if (!isDisabled && isCurrentMonth) toggleDate(date);
                }}
                aria-label={`${isSelected ? "Deselect" : "Select"} ${date.toLocaleDateString()}`}
                aria-pressed={isSelected}
                className={cn(
                  "h-8 w-8 rounded-md text-sm font-normal transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  !isCurrentMonth && "invisible",
                  isCurrentMonth && !isSelected && !isDisabled && "hover-elevate",
                  isDisabled && "text-muted-foreground/40 cursor-not-allowed",
                  isSelected && "bg-primary text-primary-foreground",
                  !isSelected && isCurrentMonth && !isDisabled && "text-foreground",
                  isTodayDate && !isSelected && "bg-accent text-accent-foreground font-medium"
                )}
              >
                {date.getDate()}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
