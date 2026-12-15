import { svg, type SVGTemplateResult } from 'lit';
import type { TemplateId } from '../config';

/** Small line drawings of each layout for the setup wizard (currentColor, 120×70). */
const unit = svg`<rect x="4" y="24" width="24" height="22" rx="3"/><circle cx="16" cy="35" r="6"/>`;
const radiator = (x: number) => svg`<rect x=${x} y="22" width="16" height="26" rx="2"/>
  <line x1=${x + 5} y1="24" x2=${x + 5} y2="46"/><line x1=${x + 11} y1="24" x2=${x + 11} y2="46"/>`;
const tank = (x: number, label: string) => svg`<rect x=${x} y="14" width="18" height="40" rx="8"/>
  <text x=${x + 9} y="38" font-size="8" text-anchor="middle" stroke="none" fill="currentColor">${label}</text>`;
const pipe = (x1: number, x2: number, y = 30) => svg`<line x1=${x1} y1=${y} x2=${x2} y2=${y}/><line x1=${x1} y1=${y + 10} x2=${x2} y2=${y + 10}/>`;

const DRAWINGS: Record<TemplateId, SVGTemplateResult> = {
  buffered: svg`${unit}${pipe(28, 44)}${tank(44, 'B')}${pipe(62, 76)}${radiator(76)}<line x1="36" y1="30" x2="36" y2="62"/>${tank(96, 'W')}`,
  direct: svg`${unit}${pipe(28, 70)}${radiator(70)}${radiator(92)}`,
  heating_only: svg`${unit}${pipe(28, 50)}${tank(50, 'B')}${pipe(68, 88)}${radiator(88)}`,
  separated: svg`${unit}${pipe(28, 50)}<rect x="50" y="16" width="10" height="38" rx="3"/>${pipe(60, 84)}${radiator(84)}`,
};

export function layoutPicture(template: TemplateId): SVGTemplateResult {
  return svg`<svg viewBox="0 0 120 70" width="120" height="70" aria-hidden="true" fill="none" stroke="currentColor"
    stroke-width="1.6" stroke-linecap="round">${DRAWINGS[template]}</svg>`;
}
