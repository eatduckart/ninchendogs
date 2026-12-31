/**
 * Care (gate G3, the owner's pick): one large button at the bottom of the home opens a
 * small drawer with Food, Water, Toy and Call. Food and Toy show their choices in place of those
 * four, with Back first. The choices share a row at ordinary text size and can wrap when
 * enlarged. Every food is welcome. A toy a dog has in its mouth shows as with that dog
 * and stays there.
 * While the shop is switched on (gate G14), Shop comes last and opens its sheet. It never shows a
 * figure, a mark or a prompt. Room comes before it once there is a piece to arrange (gate G15).
 * Water serves at once; Call calls every dog at home. Each choice closes the drawer again, so the
 * dogs have the screen.
 *
 * The drawer is not modal: the scene stays in full view. Opening it moves focus to its first
 * button; Escape, a second tap on Care, or a touch on the scene puts it away. Whether it is open
 * belongs to the home (Hud).
 */
import { ChevronUp } from 'lucide-preact';
import { useComputed } from '@preact/signals';
import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { FOOD_IDS, TOY_IDS, type ToyId } from '../../game/ids';
import { en as s } from '../../strings/en';
import { useUi } from '../context';
import { CARE_ICONS, CARE_OPEN_ICON } from '../icons';
import type { DogChip } from '../types';
import { ArrangeTray } from './ArrangeTray';
import { ChoicePicker, type PickerOption } from './ChoicePicker';
import { SceneGlyphButton } from './SceneGlyphButton';

export type CareChoice = keyof typeof CARE_ICONS;
type Picker = 'food' | 'toy';

const DRAWER = 'nd-care-drawer';
const FOOD_PICKER = 'nd-food-picker';
const TOY_PICKER = 'nd-toy-picker';

export function Care({ open, onOpenChange, onOpenShop, careButton, iconsOnly }: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onOpenShop: () => void;
  /** The shop hands focus back here too. */
  readonly careButton: RefObject<HTMLButtonElement>;
  readonly iconsOnly: boolean;
}) {
  const { actions, hud } = useUi();
  const [picker, setPicker] = useState<Picker | null>(null);
  const foodButton = useRef<HTMLButtonElement>(null);
  const toyButton = useRef<HTMLButtonElement>(null);
  const hasShop = useComputed(() => !!hud.value.shop).value;
  const canArrange = useComputed(() => !!hud.value.canArrange).value;
  /** The button a closed picker hands focus back to, once the four buttons are back. */
  const returnTo = useRef<Picker | null>(null);

  // Set up the drawer before paint. A quick tap on Food or Toy can reach it
  // before a later effect and would otherwise be cleared by the opening reset.
  useLayoutEffect(() => {
    setPicker(null);
    returnTo.current = null;
    if (!open) return;
    actions.careOpened();
    foodButton.current?.focus();
  }, [open, actions]);

  // The shell hears while the toy picker is open. The view stays as it is meanwhile (gate G2 'home.tossView').
  const choosingToy = open && picker === 'toy';
  useEffect(() => {
    if (!choosingToy) return;
    actions.choosingToy(true);
    return () => actions.choosingToy(false);
  }, [choosingToy, actions]);

  // Before paint too, so focus is never between the picker and its opener.
  useLayoutEffect(() => {
    if (picker !== null || returnTo.current === null) return;
    (returnTo.current === 'food' ? foodButton : toyButton).current?.focus();
    returnTo.current = null;
  }, [picker]);

  // Arranging takes Care's place at the bottom of the home (G15). Focus comes back here after it.
  const arranging = useComputed(() => hud.value.arranging ?? null).value;
  const arrangingNow = arranging !== null, wasArranging = useRef(false);
  useLayoutEffect(() => {
    if (arrangingNow) onOpenChange(false);
    // Behind an open sheet the keys stay in the sheet.
    else if (wasArranging.current && document.activeElement === document.body) careButton.current?.focus();
    wasArranging.current = arrangingNow;
  }, [arrangingNow]);

  /** A choice was made, or the drawer was put away: close it and hand focus back to Care. */
  const finish = () => {
    onOpenChange(false);
    careButton.current?.focus();
  };
  const closePicker = () => {
    returnTo.current = picker;
    setPicker(null);
  };
  const openPicker = (next: Picker) => {
    setPicker(next);
    if (next === 'food') actions.careOpened();
  };
  const toggle = {
    'aria-expanded': open,
    'aria-controls': open ? DRAWER : undefined,
    onClick: () => onOpenChange(!open),
  };

  if (arranging) return <div class="nd-care-area"><ArrangeTray view={arranging} /></div>;
  return (
    <div
      class="nd-care-area"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.preventDefault();
        event.stopPropagation();
        // The picker is still open when Tab moves focus to the Care button below it.
        if (picker) closePicker();
        else finish();
      }}
    >
      {open && (
        <div id={DRAWER} class="nd-care-drawer" role="group" aria-label={s.care.group}>
          {picker === 'food' ? (
            <ChoicePicker
              id={FOOD_PICKER}
              testIdPrefix="food"
              title={s.care.chooseFood}
              options={FOOD_IDS.map((food) => ({ id: food, label: s.foods[food] }))}
              onPick={(food) => {
                actions.serveFood(food);
                finish();
              }}
              onClose={closePicker}
            />
          ) : picker === 'toy' ? (
            <ChoicePicker
              id={TOY_PICKER}
              testIdPrefix="toy"
              title={s.care.chooseToy}
              options={toyOptions(hud.value.dogs, hud.value.pendingToys)}
              reserveNotes={[s.care.toyPending, ...hud.value.dogs.map((dog) => s.care.toyWith(dog.name))]}
              onPick={(toy) => {
                actions.tossToy(toy);
                finish();
              }}
              onClose={closePicker}
            />
          ) : (
            <div class="nd-tray" data-choices={hasShop && canArrange ? 6 : hasShop || canArrange ? 5 : undefined}>
              <CareChoiceButton choice="food" label={s.care.food} buttonRef={foodButton} onClick={() => openPicker('food')} />
              <CareChoiceButton
                choice="water"
                label={s.care.water}
                onClick={() => {
                  actions.serveWater();
                  finish();
                }}
              />
              <CareChoiceButton choice="toy" label={s.care.toy} buttonRef={toyButton} onClick={() => openPicker('toy')} />
              <CareChoiceButton
                choice="call"
                label={s.care.call}
                onClick={() => {
                  for (const dog of hud.value.dogs) actions.call(dog.id);
                  finish();
                }}
              />
              {canArrange && (
                <CareChoiceButton choice="arrange" label={s.care.arrange} name={s.arrange.title} onClick={() => actions.arrange({ kind: 'open' })} />
              )}
              {hasShop && (
                <CareChoiceButton
                  choice="shop"
                  label={s.care.shop}
                  onClick={() => {
                    finish();
                    onOpenShop();
                  }}
                />
              )}
            </div>
          )}
        </div>
      )}
      {iconsOnly ? (
        <SceneGlyphButton
          icon={CARE_OPEN_ICON}
          label={s.care.open}
          buttonRef={careButton}
          testId="care-open"
          {...toggle}
        />
      ) : (
        <button ref={careButton} type="button" class="nd-care-open" data-testid="care-open" {...toggle}>
          <CARE_OPEN_ICON aria-hidden="true" />
          <span>{s.care.open}</span>
          <ChevronUp class="nd-care-chevron" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/**
 * A toy on its way keeps its place. As soon as a dog picks it up, show who has it,
 * even if the last toss is still in the queue for this frame.
 */
export function toyOptions(dogs: readonly DogChip[], pending: readonly ToyId[] = []): PickerOption<ToyId>[] {
  return TOY_IDS.map((toy) => {
    const holder = dogs.find((dog) => dog.holding === toy);
    const option = { id: toy, label: s.toys[toy] };
    if (holder) return { ...option, unavailable: s.care.toyWith(holder.name) };
    if (pending.includes(toy)) return { ...option, unavailable: s.care.toyPending };
    return option;
  });
}

function CareChoiceButton({ choice, label, name, onClick, buttonRef }: {
  readonly choice: CareChoice;
  readonly label: string;
  /** Said in place of a label too short to stand alone. */
  readonly name?: string;
  readonly onClick: () => void;
  readonly buttonRef?: RefObject<HTMLButtonElement>;
}) {
  const Icon = CARE_ICONS[choice];
  return (
    <button ref={buttonRef} type="button" class="nd-care" data-testid={`care-${choice}`} aria-label={name} onClick={onClick}>
      <Icon aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
