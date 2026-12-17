/** "dezembro" -> "Dezembro" */
export function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase("pt-BR") + text.slice(1);
}

/** Singular ou plural: plural(2, "conta", "contas") -> "2 contas" */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}
