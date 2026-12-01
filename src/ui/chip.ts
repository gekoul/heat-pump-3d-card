/** 3D-anchored label chips, built from text nodes only (config names can never inject HTML). */
export interface Chip { root: HTMLElement; value: HTMLElement }

export function makeChip(doc: Document, label: string, cls = ''): Chip {
  const root = doc.createElement('div');
  root.className = `chip ${cls}`.trim();
  if (label) {
    const span = doc.createElement('span');
    span.textContent = label;
    root.appendChild(span);
  }
  const value = doc.createElement('b');
  root.appendChild(value);
  return { root, value };
}

/** Shows `text`; a missing value greys the chip out (no hot/cold colour on "no data"). */
export function setChipValue(chip: Chip, value: number | null, text: string): void {
  chip.value.textContent = text;
  chip.root.classList.toggle('off', value === null);
}
