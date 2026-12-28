import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  format,
  startOfMonth,
  startOfYear,
  subDays,
  subMonths,
} from "date-fns";
import { es } from "date-fns/locale";
import type { DateRange } from "react-day-picker";

export type ScheduledReportType = "sales" | "purchases" | "quotes";

export type ScheduleFrequency =
  | "weekly"
  | "biweekly"
  | "monthly"
  | "quarterly"
  | "custom";

export type BiweeklyMode = "days_1_15" | "days_15_last" | "every_14_days";
export type MonthlyMode = "day_1" | "day_15" | "last_day" | "custom_day";
export type QuarterlyMode = "first_day" | "last_day" | "custom_day";
export type CustomUnit = "days" | "weeks" | "months";

export type SchedulePeriodPreset =
  | "auto_period"
  | "current_month"
  | "prev_month"
  | "current_year"
  | "all_history";

export interface ReportScheduleConfig {
  id: string;
  reportType: ScheduledReportType;
  enabled: boolean;
  frequency: ScheduleFrequency;
  /** 0 = Domingo, 1 = Lunes, ..., 6 = Sábado */
  daysOfWeek: number[];
  biweeklyMode: BiweeklyMode;
  monthlyMode: MonthlyMode;
  quarterlyMode: QuarterlyMode;
  /** 1..28 para día personalizado mensual o trimestral */
  dayOfMonth: number;
  customInterval: number;
  customUnit: CustomUnit;
  /** Formato "HH:mm" en 24h (ej. "08:00") */
  sendTime: string;
  periodPreset: SchedulePeriodPreset;
  recipients: string[];
  attachPdf: boolean;
  attachExcel: boolean;
  customNote: string;
  /** Filtro opcional guardado (cliente o proveedor) */
  filterEntity: string | null;
  quoteStatusFilter?: string;
  nextRunAt: number;
  lastSentAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export const WEEKDAY_OPTIONS: { value: number; short: string; full: string }[] = [
  { value: 1, short: "Lun", full: "lunes" },
  { value: 2, short: "Mar", full: "martes" },
  { value: 3, short: "Mié", full: "miércoles" },
  { value: 4, short: "Jue", full: "jueves" },
  { value: 5, short: "Vie", full: "viernes" },
  { value: 6, short: "Sáb", full: "sábado" },
  { value: 0, short: "Dom", full: "domingo" },
];

export const REPORT_TYPE_LABELS: Record<ScheduledReportType, string> = {
  sales: "Reporte de Ventas",
  purchases: "Reporte de Compras",
  quotes: "Reporte de Cotizaciones",
};

function parseSendTime(sendTime?: string): { hours: number; minutes: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec((sendTime || "08:00").trim());
  if (!match) return { hours: 8, minutes: 0 };
  const hours = Math.min(23, Math.max(0, Number(match[1])));
  const minutes = Math.min(59, Math.max(0, Number(match[2])));
  return { hours, minutes };
}

function withTime(base: Date, hours: number, minutes: number): Date {
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    hours,
    minutes,
    0,
    0
  );
}

function getLastDayOfMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function formatTime12h(sendTime: string): string {
  const { hours, minutes } = parseSendTime(sendTime);
  const suffix = hours >= 12 ? "PM" : "AM";
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${String(h12).padStart(2, "0")}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

export function computeNextRunAt(
  cfg: Pick<
    ReportScheduleConfig,
    | "frequency"
    | "daysOfWeek"
    | "biweeklyMode"
    | "monthlyMode"
    | "quarterlyMode"
    | "dayOfMonth"
    | "customInterval"
    | "customUnit"
    | "sendTime"
    | "lastSentAt"
  >,
  fromDate: Date = new Date()
): number {
  const { hours, minutes } = parseSendTime(cfg.sendTime);
  const minThreshold = fromDate.getTime() + 15_000;

  if (cfg.frequency === "weekly") {
    const activeDays =
      cfg.daysOfWeek && cfg.daysOfWeek.length > 0 ? cfg.daysOfWeek : [1];
    for (let offset = 0; offset <= 7; offset++) {
      const candidate = withTime(addDays(fromDate, offset), hours, minutes);
      if (
        activeDays.includes(candidate.getDay()) &&
        candidate.getTime() > minThreshold
      ) {
        return candidate.getTime();
      }
    }
    return withTime(addDays(fromDate, 7), hours, minutes).getTime();
  }

  if (cfg.frequency === "biweekly") {
    if (cfg.biweeklyMode === "every_14_days") {
      if (!cfg.lastSentAt) {
        const todayCandidate = withTime(fromDate, hours, minutes);
        if (todayCandidate.getTime() > minThreshold) {
          return todayCandidate.getTime();
        }
        return withTime(addDays(fromDate, 14), hours, minutes).getTime();
      }
      let cursor = withTime(new Date(cfg.lastSentAt), hours, minutes);
      while (cursor.getTime() <= minThreshold) {
        cursor = withTime(addDays(cursor, 14), hours, minutes);
      }
      return cursor.getTime();
    }

    for (let m = 0; m <= 3; m++) {
      const monthDate = addMonths(new Date(fromDate.getFullYear(), fromDate.getMonth(), 1), m);
      const y = monthDate.getFullYear();
      const mo = monthDate.getMonth();
      const lastDay = getLastDayOfMonth(y, mo);
      const targetDays =
        cfg.biweeklyMode === "days_15_last" ? [15, lastDay] : [1, 15];

      for (const d of targetDays) {
        const candidate = new Date(y, mo, d, hours, minutes, 0, 0);
        if (candidate.getTime() > minThreshold) {
          return candidate.getTime();
        }
      }
    }
  }

  if (cfg.frequency === "monthly") {
    const safeCustomDay = Math.min(28, Math.max(1, Number(cfg.dayOfMonth) || 1));
    for (let m = 0; m <= 3; m++) {
      const monthDate = addMonths(new Date(fromDate.getFullYear(), fromDate.getMonth(), 1), m);
      const y = monthDate.getFullYear();
      const mo = monthDate.getMonth();
      const lastDay = getLastDayOfMonth(y, mo);
      const targetDay =
        cfg.monthlyMode === "day_1"
          ? 1
          : cfg.monthlyMode === "day_15"
          ? 15
          : cfg.monthlyMode === "last_day"
          ? lastDay
          : Math.min(safeCustomDay, lastDay);

      const candidate = new Date(y, mo, targetDay, hours, minutes, 0, 0);
      if (candidate.getTime() > minThreshold) {
        return candidate.getTime();
      }
    }
  }

  if (cfg.frequency === "quarterly") {
    const safeCustomDay = Math.min(28, Math.max(1, Number(cfg.dayOfMonth) || 1));
    const quarterMonths =
      cfg.quarterlyMode === "last_day" ? [2, 5, 8, 11] : [0, 3, 6, 9];

    for (let m = 0; m <= 14; m++) {
      const monthDate = addMonths(new Date(fromDate.getFullYear(), fromDate.getMonth(), 1), m);
      const y = monthDate.getFullYear();
      const mo = monthDate.getMonth();
      if (!quarterMonths.includes(mo)) continue;

      const lastDay = getLastDayOfMonth(y, mo);
      const targetDay =
        cfg.quarterlyMode === "first_day"
          ? 1
          : cfg.quarterlyMode === "last_day"
          ? lastDay
          : Math.min(safeCustomDay, lastDay);

      const candidate = new Date(y, mo, targetDay, hours, minutes, 0, 0);
      if (candidate.getTime() > minThreshold) {
        return candidate.getTime();
      }
    }
  }

  // Personalizado (cada N días / semanas / meses)
  const interval = Math.max(1, Math.min(365, Number(cfg.customInterval) || 1));
  const stepFn = (d: Date) =>
    cfg.customUnit === "weeks"
      ? addWeeks(d, interval)
      : cfg.customUnit === "months"
      ? addMonths(d, interval)
      : addDays(d, interval);

  if (!cfg.lastSentAt) {
    const todayCandidate = withTime(fromDate, hours, minutes);
    if (todayCandidate.getTime() > minThreshold) {
      return todayCandidate.getTime();
    }
    return withTime(stepFn(fromDate), hours, minutes).getTime();
  }

  let cursor = withTime(new Date(cfg.lastSentAt), hours, minutes);
  let guard = 0;
  while (cursor.getTime() <= minThreshold && guard < 500) {
    cursor = withTime(stepFn(cursor), hours, minutes);
    guard++;
  }
  return cursor.getTime();
}

export function resolveScheduleDateRange(
  cfg: Pick<
    ReportScheduleConfig,
    "frequency" | "periodPreset" | "customInterval" | "customUnit"
  >,
  refDate: Date = new Date()
): DateRange | undefined {
  if (cfg.periodPreset === "all_history") {
    return undefined;
  }
  if (cfg.periodPreset === "current_month") {
    return { from: startOfMonth(refDate), to: endOfMonth(refDate) };
  }
  if (cfg.periodPreset === "prev_month") {
    const prev = subMonths(refDate, 1);
    return { from: startOfMonth(prev), to: endOfMonth(prev) };
  }
  if (cfg.periodPreset === "current_year") {
    return { from: startOfYear(refDate), to: refDate };
  }

  // auto_period: ventana automática coherente con la frecuencia elegida
  if (cfg.frequency === "weekly") {
    return { from: subDays(refDate, 6), to: refDate };
  }
  if (cfg.frequency === "biweekly") {
    return { from: subDays(refDate, 14), to: refDate };
  }
  if (cfg.frequency === "monthly") {
    return { from: subDays(refDate, 29), to: refDate };
  }
  if (cfg.frequency === "quarterly") {
    return { from: subDays(refDate, 89), to: refDate };
  }

  const n = Math.max(1, Number(cfg.customInterval) || 1);
  if (cfg.customUnit === "weeks") {
    return { from: subDays(refDate, n * 7 - 1), to: refDate };
  }
  if (cfg.customUnit === "months") {
    return { from: subDays(refDate, n * 30 - 1), to: refDate };
  }
  return { from: subDays(refDate, Math.max(0, n - 1)), to: refDate };
}

export function describeScheduleCadence(
  cfg: Pick<
    ReportScheduleConfig,
    | "frequency"
    | "daysOfWeek"
    | "biweeklyMode"
    | "monthlyMode"
    | "quarterlyMode"
    | "dayOfMonth"
    | "customInterval"
    | "customUnit"
    | "sendTime"
  >
): string {
  const timeStr = formatTime12h(cfg.sendTime);

  if (cfg.frequency === "weekly") {
    const selected = WEEKDAY_OPTIONS.filter((w) =>
      (cfg.daysOfWeek?.length ? cfg.daysOfWeek : [1]).includes(w.value)
    ).map((w) => w.full);
    const daysLabel =
      selected.length === 7
        ? "todos los días"
        : selected.length === 1
        ? `cada ${selected[0]}`
        : `cada ${selected.slice(0, -1).join(", ")} y ${selected[selected.length - 1]}`;
    return `Semanal (${daysLabel}) a las ${timeStr}`;
  }

  if (cfg.frequency === "biweekly") {
    const modeText =
      cfg.biweeklyMode === "days_15_last"
        ? "los días 15 y último de cada mes"
        : cfg.biweeklyMode === "every_14_days"
        ? "cada 14 días"
        : "los días 1 y 15 de cada mes";
    return `Quincenal (${modeText}) a las ${timeStr}`;
  }

  if (cfg.frequency === "monthly") {
    const modeText =
      cfg.monthlyMode === "day_1"
        ? "el día 1 de cada mes"
        : cfg.monthlyMode === "day_15"
        ? "el día 15 de cada mes"
        : cfg.monthlyMode === "last_day"
        ? "el último día de cada mes"
        : `el día ${cfg.dayOfMonth || 1} de cada mes`;
    return `Mensual (${modeText}) a las ${timeStr}`;
  }

  if (cfg.frequency === "quarterly") {
    const modeText =
      cfg.quarterlyMode === "first_day"
        ? "el día 1 de cada trimestre (Ene, Abr, Jul, Oct)"
        : cfg.quarterlyMode === "last_day"
        ? "el cierre de cada trimestre (Mar, Jun, Sep, Dic)"
        : `el día ${cfg.dayOfMonth || 1} de cada trimestre`;
    return `Trimestral (${modeText}) a las ${timeStr}`;
  }

  const n = Math.max(1, Number(cfg.customInterval) || 1);
  const unitLabel =
    cfg.customUnit === "weeks"
      ? n === 1
        ? "semana"
        : "semanas"
      : cfg.customUnit === "months"
      ? n === 1
        ? "mes"
        : "meses"
      : n === 1
      ? "día"
      : "días";
  return `Cada ${n} ${unitLabel} a las ${timeStr}`;
}

export function describePeriodPreset(
  cfg: Pick<
    ReportScheduleConfig,
    "frequency" | "periodPreset" | "customInterval" | "customUnit"
  >
): string {
  if (cfg.periodPreset === "current_month") return "acumulado del mes en curso";
  if (cfg.periodPreset === "prev_month") return "mes anterior completo";
  if (cfg.periodPreset === "current_year") return "acumulado del año en curso";
  if (cfg.periodPreset === "all_history") return "todo el historial";

  if (cfg.frequency === "weekly") return "últimos 7 días";
  if (cfg.frequency === "biweekly") return "últimos 15 días";
  if (cfg.frequency === "monthly") return "últimos 30 días";
  if (cfg.frequency === "quarterly") return "últimos 90 días (trimestre)";

  const n = Math.max(1, Number(cfg.customInterval) || 1);
  if (cfg.customUnit === "weeks") return `últimas ${n} semana(s)`;
  if (cfg.customUnit === "months") return `últimos ${n} mes(es)`;
  return `últimos ${n} día(s)`;
}

export function formatNextRunLabel(timestampMs: number): string {
  if (!timestampMs) return "—";
  return format(new Date(timestampMs), "EEEE d 'de' LLL, yyyy '·' hh:mm a", {
    locale: es,
  });
}
