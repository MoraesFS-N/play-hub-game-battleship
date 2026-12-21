export const paints = {
  steel: ['Aço', '#809eae'],
  jade: ['Jade', '#24ac8b'],
  sand: ['Areia', '#d7a262'],
  violet: ['Violeta', '#a285df'],
};
export const flags = {
  red: ['Rubi', '#ff424c'],
  gold: ['Ouro', '#ffcf35'],
  blue: ['Azul', '#419aff'],
  green: ['Lima', '#92f342'],
};
export type Livery = { paint: keyof typeof paints; flag: keyof typeof flags };
export const standard: Livery = { paint: 'steel', flag: 'red' };

export function customize(current: Livery, change: (value: Livery) => void) {
  const panel = document.createElement('div');
  panel.className = 'livery';
  for (const key of ['paint', 'flag'] as const) {
    const choices = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = key === 'paint' ? 'Pintura' : 'Bandeira';
    choices.append(legend);
    for (const [value, [label, color]] of Object.entries(key === 'paint' ? paints : flags)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.title = label;
      button.setAttribute('aria-label', legend.textContent + ' ' + label);
      button.setAttribute('aria-pressed', String(current[key] === value));
      button.style.setProperty('--choice', color);
      button.onclick = () => change({ ...current, [key]: value });
      choices.append(button);
    }
    panel.append(choices);
  }
  return panel;
}
