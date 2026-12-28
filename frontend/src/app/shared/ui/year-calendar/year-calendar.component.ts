import {
    ChangeDetectionStrategy,
    Component,
    ElementRef,
    ViewChild,
    computed,
    effect,
    input,
    output,
    signal,
} from '@angular/core';
import {
    addMonths,
    eachDayOfInterval,
    endOfMonth,
    endOfWeek,
    format,
    isAfter,
    isSameDay,
    isSameMonth,
    isToday,
    setMonth,
    setYear,
    startOfMonth,
    startOfToday,
    startOfWeek,
    subMonths,
} from 'date-fns';
import { IconComponent } from '../icon/icon.component';

type ViewMode = 'days' | 'years' | 'months';

/**
 * Port of old_hrms components/examples/c-calendar-13.tsx (YearCalendar): day grid with a month/year picker.
 * Dates after maxDate (default: today) cannot be chosen.
 *
 *   <app-year-calendar [selected]="dob" [maxDate]="maxDob" (selectedChange)="dob = $event" />
 */
@Component({
    selector: 'app-year-calendar',
    standalone: true,
    imports: [IconComponent],
    templateUrl: './year-calendar.component.html',
    styleUrls: ['./year-calendar.component.scss'],
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class YearCalendarComponent {
    readonly selected = input<Date | undefined>(undefined);
    readonly maxDate = input<Date | undefined>(undefined);
    /** Month shown when nothing is selected; default: the upper limit (old behaviour, where the limit was today). */
    readonly startDate = input<Date | undefined>(undefined);
    /** Emits the picked day (old: onSelect). */
    readonly selectedChange = output<Date | undefined>();

    @ViewChild('yearsGrid') yearsGrid?: ElementRef<HTMLDivElement>;

    private readonly today = startOfToday();
    readonly upperLimit = computed(() => this.maxDate() ?? this.today);

    readonly viewDate = signal<Date>(this.today);
    readonly viewMode = signal<ViewMode>('days');
    readonly selectedYear = signal<number>(this.today.getFullYear());

    readonly months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    readonly weekdays = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

    /** past 100 years up to the upper limit year */
    readonly years = computed(() => {
        const maxYear = this.upperLimit().getFullYear();
        const result: number[] = [];
        for (let y = maxYear; y >= maxYear - 100; y--) {
            result.push(y);
        }
        return result;
    });

    readonly daysInGrid = computed(() => {
        const monthStart = startOfMonth(this.viewDate());
        const monthEnd = endOfMonth(monthStart);
        return eachDayOfInterval({
            start: startOfWeek(monthStart, { weekStartsOn: 0 }),
            end: endOfWeek(monthEnd, { weekStartsOn: 0 }),
        });
    });

    readonly isNextMonthDisabled = computed(() =>
        isAfter(startOfMonth(addMonths(this.viewDate(), 1)), this.upperLimit())
    );

    constructor() {
        // old: useState(selected || upperLimitDate) - the view starts on the selected day (or the limit)
        // (the screens load their data asynchronously, so a selected day that arrives later moves the view too)
        let initialised = false;
        effect(() => {
            const selected = this.selected();
            if (selected || !initialised) {
                const start = selected ?? this.startDate() ?? this.upperLimit();
                initialised = true;
                this.viewDate.set(start);
                this.selectedYear.set(start.getFullYear());
            }
        });
        // scroll to the active year when the years view opens
        effect(() => {
            if (this.viewMode() === 'years') {
                setTimeout(() => {
                    const active = this.yearsGrid?.nativeElement.querySelector('.active') as HTMLElement | null;
                    active?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                });
            }
        });
    }

    label(day: Date): string {
        return format(day, 'PPPP');
    }

    dayNumber(day: Date): string {
        return format(day, 'd');
    }

    monthYear(): string {
        return format(this.viewDate(), 'MMMM yyyy');
    }

    isCurrentMonth(day: Date): boolean {
        return isSameMonth(day, this.viewDate());
    }

    isSelected(day: Date): boolean {
        const s = this.selected();
        return s ? isSameDay(day, s) : false;
    }

    isToday(day: Date): boolean {
        return isToday(day);
    }

    isFuture(day: Date): boolean {
        return isAfter(day, this.upperLimit());
    }

    prevMonth(): void {
        this.viewDate.update((d) => subMonths(d, 1));
    }

    nextMonth(): void {
        const next = addMonths(this.viewDate(), 1);
        if (!isAfter(startOfMonth(next), this.upperLimit())) {
            this.viewDate.set(next);
        }
    }

    pickYear(year: number): void {
        this.selectedYear.set(year);
        this.viewMode.set('months');
    }

    pickMonth(monthIdx: number): void {
        let updated = setYear(this.viewDate(), this.selectedYear());
        updated = setMonth(updated, monthIdx);
        this.viewDate.set(updated);
        this.viewMode.set('days');
    }

    isCurrentMonthButton(idx: number): boolean {
        return this.selectedYear() === this.viewDate().getFullYear() && idx === this.viewDate().getMonth();
    }

    isFutureMonth(idx: number): boolean {
        const monthDate = setMonth(setYear(this.upperLimit(), this.selectedYear()), idx);
        return isAfter(startOfMonth(monthDate), this.upperLimit());
    }

    pick(day: Date): void {
        this.selectedChange.emit(day);
    }
}
