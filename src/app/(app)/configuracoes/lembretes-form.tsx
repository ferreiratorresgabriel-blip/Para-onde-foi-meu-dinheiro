"use client";

import { useActionState } from "react";
import { DoneNote, ErrorNote, Field, Select, SubmitButton } from "@/components/form-parts";
import { salvarLembretes } from "./actions";

const HOURS = Array.from({ length: 17 }, (_, index) => index + 5); // 5h a 21h
const DAYS = [0, 1, 2, 3, 5, 7];

/** A partir de que horas os lembretes chegam e com quantos dias de antecedência (contas novas). */
export function LembretesForm({ reminderHour, defaultRemindDays }: { reminderHour: number; defaultRemindDays: number }) {
  const [state, formAction] = useActionState(salvarLembretes, undefined);
  const days = DAYS.includes(defaultRemindDays) ? DAYS : [...DAYS, defaultRemindDays].sort((a, b) => a - b);
  return (
    <form action={formAction} className="space-y-4">
      <Field label="Hora dos lembretes" hint="Horário de Brasília. Nunca mando aviso depois das 22h.">
        <Select key={state?.fields?.hora ?? "inicial"} name="hora" onCard defaultValue={state?.fields?.hora ?? String(reminderHour)}>
          {HOURS.map((hour) => (
            <option key={hour} value={hour}>
              {hour}h
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Avisar as contas novas" hint="Dá para mudar em cada conta depois.">
        <Select
          key={state?.fields?.diasAntes ?? "inicial"}
          name="diasAntes"
          onCard
          defaultValue={state?.fields?.diasAntes ?? String(defaultRemindDays)}
        >
          {days.map((day) => (
            <option key={day} value={day}>
              {day === 0 ? "Só no dia" : day === 1 ? "1 dia antes" : `${day} dias antes`}
            </option>
          ))}
        </Select>
      </Field>
      <ErrorNote message={state?.error} />
      {state?.ok && <DoneNote>Lembretes ajustados.</DoneNote>}
      <SubmitButton variant="onCard">Salvar</SubmitButton>
    </form>
  );
}
