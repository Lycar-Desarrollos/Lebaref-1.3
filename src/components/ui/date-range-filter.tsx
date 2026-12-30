"use client";

import React from "react";
import { DateRange } from "react-day-picker";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { Calendar as CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Compara de forma inclusiva un timestamp numérico o fecha string (ISO / YYYY-MM-DD)
 * contra un rango DateRange en hora local.
 */
export function enRangoFecha(
  valor: number | string | null | undefined,
  rango: DateRange | undefined
): boolean {
  if (!rango?.from) return true;
  if (valor === null || valor === undefined || valor === "") return false;

  let fecha: Date;
  if (typeof valor === "number") {
    fecha = new Date(valor);
  } else {
    const str = String(valor).trim();
    const matchIso = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (matchIso) {
      fecha = new Date(
        Number(matchIso[1]),
        Number(matchIso[2]) - 1,
        Number(matchIso[3])
      );
    } else {
      fecha = new Date(str);
    }
  }

  if (Number.isNaN(fecha.getTime())) return false;

  const inicio = new Date(rango.from);
  inicio.setHours(0, 0, 0, 0);

  const fin = new Date(rango.to ?? rango.from);
  fin.setHours(23, 59, 59, 999);

  return fecha >= inicio && fecha <= fin;
}

export function DateRangeFilter({
  date,
  onChange,
  placeholder = "Filtrar por fecha...",
  className,
}: {
  date: DateRange | undefined;
  onChange: (d: DateRange | undefined) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={cn(
            "justify-start text-left font-normal h-9 px-3 text-xs",
            !date?.from && "text-muted-foreground",
            className
          )}
        >
          <CalendarIcon className="mr-2 h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {date?.from ? (
              date.to ? (
                <>
                  {format(date.from, "d 'de' LLL, y", { locale: es })} -{" "}
                  {format(date.to, "d 'de' LLL, y", { locale: es })}
                </>
              ) : (
                format(date.from, "d 'de' LLL, y", { locale: es })
              )
            ) : (
              placeholder
            )}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          initialFocus
          mode="range"
          defaultMonth={date?.from}
          selected={date}
          onSelect={onChange}
          numberOfMonths={1}
          locale={es}
        />
      </PopoverContent>
    </Popover>
  );
}
