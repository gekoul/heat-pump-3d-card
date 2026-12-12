import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { HeatPump3dCard } from '../src/heat-pump-3d-card';
import { Hp3dHud } from '../src/ui/hud';
import { makeChip } from '../src/ui/chip';

const cssOf = (s: unknown): string => (Array.isArray(s) ? s : [s]).map((r) => (r as { cssText: string }).cssText).join('\n');
const narrow = (css: string) => css.slice(css.indexOf('@container (max-width: 520px)'));

describe('phone layout', () => {
  it('card_styles_compact_chips_in_a_narrow_container_query', () => {
    const css = cssOf((HeatPump3dCard as unknown as { styles: unknown }).styles);
    expect(css).toMatch(/\.stage\s*\{[^}]*container-type:\s*inline-size/);
    const q = narrow(css);
    expect(q).toMatch(/\.chip span\s*\{\s*display:\s*none/);
    expect(q).toMatch(/\.chip\.minor\s*\{\s*display:\s*none/);
    expect(q).toMatch(/\.chip\s*\{[^}]*padding:\s*2px 6px[^}]*font-size:\s*10px/);
    expect(q).toMatch(/\.view-actions\s*\{[^}]*bottom:\s*8px/);
  });

  it('hud_styles_shrink_kpis_and_move_the_pill_in_a_narrow_container_query', () => {
    const q = narrow(cssOf((Hp3dHud as unknown as { styles: unknown }).styles));
    expect(q).toMatch(/\.n\s*\{[^}]*font-size:\s*24px/);
    expect(q).toMatch(/\.pill\s*\{[^}]*left:\s*14px/);
  });

  it('chip_keeps_name_in_a_span_so_css_can_hide_it', () => {
    const c = makeChip(document, 'Attic', 'minor');
    expect(c.root.classList.contains('minor')).toBe(true);
    expect(c.root.querySelector('span')?.textContent).toBe('Attic');
    expect(c.root.querySelector('b')).toBe(c.value);
  });

  it('runtime_marks_collector_and_unmixed_chips_minor_only', () => {
    expect(readFileSync('src/scene/runtime.ts', 'utf8')).toMatch(/cfg\.zones\[i\]\.name, 'minor'\)/);
    const src = readFileSync('src/scene/runtime.ts', 'utf8');
    const cls = (key: string) => src.match(new RegExp(`${key}:[^\\n]*?, '([a-z ]+)'\\),`))?.[1];
    for (const k of ['flowCollector', 'returnCollector', 'directFlow', 'dhwTop', 'bufTop']) expect(cls(k)).toMatch(/\bminor\b/);
    for (const k of ['outdoor', 'flow', 'ret']) expect(cls(k) ?? '').not.toMatch(/\bminor\b/);
  });
  it('runtime_marks_the_hybrid_boiler_chips_minor', () => {
    const src = readFileSync('src/scene/runtime.ts', 'utf8');
    for (const k of ['boilerSupply', 'boilerReturn']) expect(src).toMatch(new RegExp(`${k}: [^\\n]*'(hot|cold) minor'\\)`));
  });
});
