/**
 * Who's home today: everyone, or a group of dogs that is never empty. Every dog's tile stays
 * enabled (a screen reader never hears a dog announced as unavailable); a tap that would leave
 * nobody ticked simply changes nothing. There is deliberately no explanation text (gate G1).
 * Each dog's tile carries the dog's mark beside the name, the same whether ticked or not (an
 * unticked dog is never greyed or faded). The roster comes from the HudModel, so every dog pack
 * in the registry appears here.
 */
import { useComputed } from '@preact/signals';
import { en as s } from '../../strings/en';
import { useUi } from '../context';
import { MarkGroup } from '../DogMark';
import { Tile } from './controls';
import { updateSetting } from './update';
import { dogsAtHome, sameChoice, toggleDog, type HomeChoice } from './whoIsHome';

export function HomeSection() {
  const { hud, settings, actions } = useUi();
  const roster = useComputed(() => hud.value.roster);
  const ids = roster.value.map((dog) => dog.id);
  const choice = settings.value.whoIsHome;
  const home = dogsAtHome(choice, ids);
  const everyone = home.length === ids.length;

  const choose = (next: HomeChoice) => {
    if (sameChoice(next, choice)) return;
    updateSetting(settings, 'whoIsHome', next);
    actions.setWhoIsHome(next);
  };

  return (
    <section class="nd-section">
      <MarkGroup>
        <fieldset class="nd-choices">
          <legend class="nd-subtitle">{s.settings.home.title}</legend>
          <Tile
            type="checkbox"
            label={s.settings.home.everyone}
            checked={everyone}
            disabled={everyone}
            testId="home-everyone"
            onChange={() => choose('all')}
          />
          {roster.value.map((dog) => (
            <Tile
              key={dog.id}
              type="checkbox"
              label={dog.name}
              mark={dog.mark}
              checked={home.includes(dog.id)}
              testId={`home-${dog.id}`}
              onChange={() => choose(toggleDog(choice, ids, dog.id))}
            />
          ))}
        </fieldset>
      </MarkGroup>
    </section>
  );
}
