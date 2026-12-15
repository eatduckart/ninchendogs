/**
 * The care tray (gate G3, provisional: four large labelled buttons). Food and Toy open a small
 * picker; Water serves at once; Call calls every dog at home.
 */
import type { RefObject } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { FOOD_IDS, TOY_IDS } from '../../game/ids';
import { en as s } from '../../strings/en';
import { useUi } from '../context';
import { CARE_ICONS } from '../icons';
import { ChoicePicker } from './ChoicePicker';

export type CareButton = keyof typeof CARE_ICONS;
type Picker = 'food' | 'toy';

const FOOD_PICKER = 'nd-food-picker';
const TOY_PICKER = 'nd-toy-picker';

export function CareTray({ onTap }: { readonly onTap: (button: CareButton) => void }) {
  const { actions, hud } = useUi();
  const [open, setOpen] = useState<Picker | null>(null);
  const foodButton = useRef<HTMLButtonElement>(null);
  const toyButton = useRef<HTMLButtonElement>(null);

  const closePicker = () => {
    const trigger = open === 'food' ? foodButton : toyButton;
    setOpen(null);
    trigger.current?.focus();
  };
  const toggle = (picker: Picker) => setOpen((current) => (current === picker ? null : picker));

  return (
    <div class="nd-tray-area">
      {open === 'food' && (
        <ChoicePicker
          id={FOOD_PICKER}
          testIdPrefix="food"
          title={s.care.chooseFood}
          options={FOOD_IDS.map((food) => ({ id: food, label: s.foods[food] }))}
          onPick={(food) => {
            actions.serveFood(food);
            closePicker();
          }}
          onClose={closePicker}
        />
      )}
      {open === 'toy' && (
        <ChoicePicker
          id={TOY_PICKER}
          testIdPrefix="toy"
          title={s.care.chooseToy}
          options={TOY_IDS.map((toy) => ({ id: toy, label: s.toys[toy] }))}
          onPick={(toy) => {
            actions.tossToy(toy);
            closePicker();
          }}
          onClose={closePicker}
        />
      )}
      <div class="nd-tray" role="group" aria-label={s.care.group}>
        <CareTrayButton
          button="food"
          label={s.care.food}
          buttonRef={foodButton}
          expanded={open === 'food'}
          controls={FOOD_PICKER}
          onClick={() => {
            onTap('food');
            toggle('food');
          }}
        />
        <CareTrayButton
          button="water"
          label={s.care.water}
          onClick={() => {
            onTap('water');
            setOpen(null);
            actions.serveWater();
          }}
        />
        <CareTrayButton
          button="toy"
          label={s.care.toy}
          buttonRef={toyButton}
          expanded={open === 'toy'}
          controls={TOY_PICKER}
          onClick={() => {
            onTap('toy');
            toggle('toy');
          }}
        />
        <CareTrayButton
          button="call"
          label={s.care.call}
          onClick={() => {
            onTap('call');
            setOpen(null);
            for (const dog of hud.value.dogs) actions.call(dog.id);
          }}
        />
      </div>
    </div>
  );
}

function CareTrayButton({ button, label, onClick, buttonRef, expanded, controls }: {
  readonly button: CareButton;
  readonly label: string;
  readonly onClick: () => void;
  readonly buttonRef?: RefObject<HTMLButtonElement>;
  /** Set only for buttons that open a picker. */
  readonly expanded?: boolean;
  readonly controls?: string;
}) {
  const Icon = CARE_ICONS[button];
  return (
    <button
      ref={buttonRef}
      type="button"
      class="nd-care"
      data-testid={`care-${button}`}
      aria-expanded={expanded}
      aria-controls={expanded ? controls : undefined}
      onClick={onClick}
    >
      <Icon />
      <span>{label}</span>
    </button>
  );
}
