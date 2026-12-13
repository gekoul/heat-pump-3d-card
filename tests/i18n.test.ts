import { en } from '../src/i18n/en';
import { el } from '../src/i18n/el';
import { formatNumber, resolveLanguage, t } from '../src/i18n';

describe('resolveLanguage', () => {
  it('config_override_wins', () => {
    expect(resolveLanguage({ config: 'el', stored: 'en', hass: { language: 'en' } })).toBe('el');
    expect(resolveLanguage({ config: 'en', stored: 'el', hass: { language: 'el' } })).toBe('en');
  });
  it('stored_choice_beats_home_assistant', () => {
    expect(resolveLanguage({ config: 'auto', stored: 'el', hass: { language: 'en' } })).toBe('el');
    expect(resolveLanguage({ stored: 'en', hass: { language: 'el' } })).toBe('en');
  });
  it('follows_home_assistant_greek', () => {
    expect(resolveLanguage({ hass: { language: 'el' } })).toBe('el');
    expect(resolveLanguage({ hass: { language: 'el-GR' } })).toBe('el');
    expect(resolveLanguage({ hass: { language: 'en', locale: { language: 'el' } } })).toBe('el');
  });
  it('anything_else_is_english', () => {
    expect(resolveLanguage({ hass: { language: 'de' } })).toBe('en');
    expect(resolveLanguage({})).toBe('en');
    expect(resolveLanguage({ config: 'fr', stored: 'xx', hass: null })).toBe('en');
  });
});

describe('string tables', () => {
  it('greek_has_every_english_key_and_nothing_else', () => {
    expect(Object.keys(el).sort()).toEqual(Object.keys(en).sort());
    for (const [k, v] of Object.entries(el)) expect(v.trim(), k).not.toBe('');
  });
  it('placeholders_match', () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    for (const k of Object.keys(en) as (keyof typeof en)[]) expect(vars(el[k]), k).toEqual(vars(en[k]));
  });
});

describe('t', () => {
  it('interpolates', () => {
    expect(t('en', 'common.zone', { n: 3 })).toBe('Zone 3');
    expect(t('el', 'common.zone', { n: 3 })).toBe('Ζώνη 3');
  });
  it('falls_back_to_english', () => {
    expect(t('de', 'kpi.heat')).toBe('Heat output');
    expect(t('el', 'kpi.heat')).toBe('Θερμική ισχύς');
  });
  it('leaves_unknown_placeholders', () => {
    expect(t('en', 'common.zone')).toBe('Zone {n}');
  });
});

describe('formatNumber', () => {
  it('uses_a_decimal_comma_in_greek', () => {
    expect(formatNumber(46.24, 1, 'el')).toBe('46,2');
    expect(formatNumber(46.24, 1, 'en')).toBe('46.2');
    expect(formatNumber(1234.5, 1, 'el')).toBe('1234,5');
  });
});

describe('short greek labels', () => {
  it('keeps_crowded_chip_labels_short', () => {
    expect(t('el', 'chip.hotWater')).toBe('ΖΝΧ');
    expect(t('el', 'chip.flowCollector')).toBe('Συλλ. προσαγωγής');
    expect(t('el', 'chip.returnCollector')).toBe('Συλλ. επιστροφής');
    expect(t('el', 'chip.unmixed')).toBe('Απευθ. κύκλωμα');
  });
  it('english_buttons_keep_their_full_text', () => {
    for (const k of ['resetView', 'show2d', 'show3d', 'engineer'] as const) expect(t('en', `btn.${k}.short`)).toBe(t('en', `btn.${k}`));
  });
});
