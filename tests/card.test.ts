import '../src/heat-pump-3d-card';

describe('heat-pump-3d-card element', () => {
  it('registers the custom element', () => {
    expect(customElements.get('heat-pump-3d-card')).toBeDefined();
  });

  it('reports a card size of 8', () => {
    const el = document.createElement('heat-pump-3d-card') as HTMLElement & { getCardSize(): number };
    expect(el.getCardSize()).toBe(8);
  });
});
