// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { MOOD_IDS } from '../../dogs/types';
import { WANT_IDS } from '../../game/ids';
import { en } from '../../strings/en';
import { byTestId, click, dogChip, mountApp, readyHud } from '../test-harness';
import type { DogChip } from '../types';
import { DogChips } from './DogChips';

let container: HTMLElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(() => {
  act(() => render(null, container));
  container.remove();
});

function show(dogs: readonly DogChip[]) {
  const onCall = vi.fn<(dog: string) => void>();
  const onPet = vi.fn<(dog: string) => void>();
  act(() => render(<DogChips dogs={dogs} onCall={onCall} onPet={onPet} />, container));
  return { onCall, onPet };
}

describe('dog chips', () => {
  test('one chip per dog in the model, named by its pack, whatever the roster', () => {
    show([dogChip('a', 'Nova'), dogChip('b', 'Juniper'), dogChip('third-pack', 'Basil')]);
    const chips = container.querySelectorAll('[data-testid^="dog-chip-"]');
    expect(chips).toHaveLength(3);
    expect(byTestId(container, 'dog-chip-third-pack').textContent).toBe('Basil');
    expect(byTestId(container, 'dog-chip-third-pack').getAttribute('aria-label')).toBe('Call Basil');
  });

  test('shows the name alone: no want, mood or boost rises or fades on screen', () => {
    for (const want of [null, ...WANT_IDS]) {
      for (const mood of MOOD_IDS) {
        show([dogChip('a', 'Nova', { want, mood, attentive: 1 })]);
        const group = byTestId(container, 'dog-chip-a').closest('li') as HTMLElement;
        expect(group.textContent).toBe(`Nova${en.hud.pet}`);
        expect(byTestId(container, 'dog-chip-a').querySelector('svg')).toBeNull();
      }
    }
  });

  test('tapping a name calls that dog', () => {
    const { onCall, onPet } = show([dogChip('a', 'Nova'), dogChip('b', 'Juniper')]);
    click(byTestId(container, 'dog-chip-b'));
    expect(onCall).toHaveBeenCalledExactlyOnceWith('b');
    expect(onPet).not.toHaveBeenCalled();
  });

  test('every dog can be petted without touch, from a labelled button beside its name', () => {
    const { onCall, onPet } = show([dogChip('a', 'Nova'), dogChip('b', 'Juniper')]);
    const pet = byTestId(container, 'pet-a');
    expect(pet.tagName).toBe('BUTTON');
    expect(pet.getAttribute('aria-label')).toBe('Pet Nova');
    expect(pet.textContent).toBe(en.hud.pet);
    click(pet);
    expect(onPet).toHaveBeenCalledExactlyOnceWith('a');
    expect(onCall).not.toHaveBeenCalled();
  });
});

describe('chips inside the home', () => {
  test('chips follow the HudModel as it changes', () => {
    const app = mountApp({ hud: readyHud([dogChip('a', 'Nova')]) });
    try {
      expect(app.host.querySelectorAll('[data-testid^="dog-chip-"]')).toHaveLength(1);
      act(() => {
        app.hud.value = readyHud([dogChip('a', 'Nova', { want: 'play' }), dogChip('b', 'Juniper')]);
      });
      expect(app.host.querySelectorAll('[data-testid^="dog-chip-"]')).toHaveLength(2);
      click(byTestId(app.host, 'dog-chip-a'));
      expect(app.actions.call).toHaveBeenCalledExactlyOnceWith('a');
      click(byTestId(app.host, 'pet-b'));
      expect(app.actions.pet).toHaveBeenCalledExactlyOnceWith('b');
    } finally {
      app.unmount();
    }
  });
});
