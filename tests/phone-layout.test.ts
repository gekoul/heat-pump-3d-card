import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { HeatPump3dCard } from '../src/heat-pump-3d-card';
import { Hp3dHud } from '../src/ui/hud';
import { makeChip, makePairChip, setPairChip } from '../src/ui/chip';
import { BOILER_CHIP } from '../src/scene/runtime';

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
    const cls = (key: string) => src.match(new RegExp(`${key}:[^\\n]*?, '([a-z ]+)'(?:, '[\\w.]+')?\\),`))?.[1];
    for (const k of ['flowCollector', 'returnCollector', 'directFlow', 'dhwTop', 'bufTop']) expect(cls(k)).toMatch(/\bminor\b/);
    for (const k of ['outdoor', 'flow', 'ret']) expect(cls(k) ?? '').not.toMatch(/\bminor\b/);
  });
  it('runtime_draws_one_minor_boiler_label', () => {
    const src = readFileSync('src/scene/runtime.ts', 'utf8');
    expect(src).toMatch(/makePairChip\(document, t\('en', 'chip\.boiler'\), 'minor', boilerLines\)/);
    expect(src).not.toMatch(/'Boiler supply'|'Boiler return'/);
  });
  it('boiler_label_has_a_supply_and_a_return_line', () => {
    const c = makePairChip(document, 'Boiler', 'minor', { supply: true, ret: true });
    expect(c.root.classList.contains('minor') && c.root.classList.contains('pair')).toBe(true);
    expect(c.root.querySelector('span')?.textContent).toBe('Boiler');
    setPairChip(c, { value: 62, text: '62.0 °C' }, { value: null, text: 'no data' });
    expect([...c.root.querySelectorAll('b')].map((b) => [b.className, b.textContent])).toEqual([['hot', '62.0 °C'], ['cold', 'no data']]);
    expect(c.root.classList.contains('off')).toBe(false);
    setPairChip(c, { value: null, text: 'no data' }, { value: null, text: 'no data' });
    expect(c.root.classList.contains('off')).toBe(true);
    // only the mapped sensors get a line
    const only = makePairChip(document, 'Boiler', 'minor', { supply: false, ret: true });
    expect([...only.root.querySelectorAll('b')].map((b) => b.className)).toEqual(['cold']);
  });
  it('boiler_label_sits_above_the_casing', () => {
    const [x, y] = BOILER_CHIP;
    // flow port is 0.12 right of centre, 0.10 below the 0.40 x 0.70 casing
    expect(Math.abs(0.12 + x)).toBeLessThan(0.05);  // label centred over the casing
    expect(y).toBeGreaterThan(0.1 + 0.7);           // above the casing top
    const css = cssOf((HeatPump3dCard as unknown as { styles: unknown }).styles);
    expect(css).toMatch(/\.chip\.pair b\s*\{\s*display:\s*block/);
  });
});

describe('half-width tablet layout', () => {
  const half = (css: string) => {
    const from = css.indexOf('@container (max-width: 760px)');
    expect(from).toBeGreaterThan(-1);
    return css.slice(from, css.indexOf('@container (max-width: 520px)'));
  };
  it('hides_secondary_chips_and_chip_names', () => {
    const q = half(cssOf((HeatPump3dCard as unknown as { styles: unknown }).styles));
    expect(q).toMatch(/\.chip span\s*\{\s*display:\s*none/);
    expect(q).toMatch(/\.chip\.minor\s*\{\s*display:\s*none/);
  });
  it('shows_one_status_line_at_the_bottom_instead_of_the_pill', () => {
    const q = half(cssOf((Hp3dHud as unknown as { styles: unknown }).styles));
    expect(q).toMatch(/\.pill\.said\s*\{\s*display:\s*none/);
    expect(q).toMatch(/\.say, \.say\.below\s*\{[^}]*top:\s*auto[^}]*bottom:\s*8px/);
  });
});

describe('medium layout', () => {
  it('moves_the_button_row_off_the_kpi_row_on_medium_cards', () => {
    const css = cssOf((HeatPump3dCard as unknown as { styles: unknown }).styles);
    const q = css.slice(css.indexOf('@container (max-width: 960px)'));
    expect(q).toMatch(/\.view-actions\s*\{[^}]*bottom:\s*8px/);
    const hud = cssOf((Hp3dHud as unknown as { styles: unknown }).styles);
    expect(hud.slice(hud.indexOf('@container (max-width: 960px)'))).toMatch(/\.eng\s*\{[^}]*max-height:\s*calc\(100% - 150px\)/);
  });
});
