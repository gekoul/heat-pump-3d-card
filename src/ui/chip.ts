/** 3D-anchored label chips, built from text nodes only (config names can never inject HTML). */
export interface Chip { root: HTMLElement; value: HTMLElement; label: HTMLElement | null }

export function makeChip(doc: Document, label: string, cls = ''): Chip {
  const root = doc.createElement('div');
  root.className = `chip ${cls}`.trim();
  let span: HTMLElement | null = null;
  if (label) {
    span = doc.createElement('span');
    span.textContent = label;
    root.appendChild(span);
  }
  const value = doc.createElement('b');
  root.appendChild(value);
  return { root, value, label: span };
}

/** Shows `text`; a missing value greys the chip out (no hot/cold colour on "no data"). */
export function setChipValue(chip: Chip, value: number | null, text: string): void {
  chip.value.textContent = text;
  chip.root.classList.toggle('off', value === null);
}

/**
 * One chip with a supply line (hot colour) and a return line (cold colour) under its label; a line is left out when
 * `lines` omits it. Both lines are text nodes.
 */
export interface PairChip { root: HTMLElement; label: HTMLElement; supply: HTMLElement | null; ret: HTMLElement | null }

export function makePairChip(doc: Document, label: string, cls: string, lines: { supply: boolean; ret: boolean }): PairChip {
  const root = doc.createElement('div');
  root.className = `chip pair ${cls}`.trim();
  const span = doc.createElement('span');
  span.textContent = label;
  root.appendChild(span);
  const line = (on: boolean, kind: 'hot' | 'cold') => {
    if (!on) return null;
    const b = doc.createElement('b');
    b.className = kind;
    root.appendChild(b);
    return b;
  };
  return { root, label: span, supply: line(lines.supply, 'hot'), ret: line(lines.ret, 'cold') };
}

/** Fills both lines; the chip greys out only when every shown line has no value. */
export function setPairChip(chip: PairChip, supply: { value: number | null; text: string }, ret: { value: number | null; text: string }): void {
  if (chip.supply) chip.supply.textContent = supply.text;
  if (chip.ret) chip.ret.textContent = ret.text;
  const any = (chip.supply && supply.value !== null) || (chip.ret && ret.value !== null);
  chip.root.classList.toggle('off', !any);
}
