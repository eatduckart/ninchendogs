/**
 * A small card about one dog (gate G3, the owner's pick), opened by tapping the dog in the scene,
 * or by the focus-only buttons in DogKeys for keyboard and switch users. It shows the dog's mark
 * and name, how the dog seems, what the dog would like right now in gentle words (or that the dog
 * is all set), Pet (one slow stroke, for anyone not using touch) and Call, and, when the pack has
 * outfits, a one-line "Outfit: <current>" that unfolds the choice. No meter, number or colour
 * stands for a want. It sits near the top of the home, over the wall and window, and stays short:
 * the outfit choice unfolds in place of the two lines and Pet and Call (they come back when it
 * folds), so the card grows by a row at most and ends above the middle of a phone's screen (the
 * smoke test holds it there), and the change shows on the dog. Under the closer cameras a dog at
 * the very back of the room can still pass behind it.
 *
 * It is not modal: the dogs stay in full view and keep reacting, the caption line keeps
 * narrating, and a tap on another dog shows that dog instead. A tap anywhere else in the scene
 * (the floor, a bowl), Escape or the close button puts it away; a stroke on a dog leaves it open.
 * While the settings sheet is open over it, Escape closes the sheet and leaves the card.
 * Everything comes from the dog's DogChip, so the card follows the HudModel as it changes
 * and a new dog pack appears here with no UI change.
 */
import { ChevronDown, X } from 'lucide-preact';
import { useEffect, useId, useRef, useState } from 'preact/hooks';
import type { DogId, OutfitChoice } from '../../dogs/types';
import { en as s } from '../../strings/en';
import { DogMark } from '../DogMark';
import { CARE_ICONS, PET_ICON } from '../icons';
import { Choices } from '../settings/controls';
import { outfitOptions } from '../settings/OutfitSection';
import type { DogChip } from '../types';

const CallIcon = CARE_ICONS.call;

export function DogCard({ dog, onClose, onPet, onCall, onOutfit }: {
  readonly dog: DogChip;
  readonly onClose: () => void;
  readonly onPet: (dog: DogId) => void;
  readonly onCall: (dog: DogId) => void;
  readonly onOutfit: (dog: DogId, choice: OutfitChoice) => void;
}) {
  const titleId = useId();
  const linesId = useId();
  const pet = useRef<HTMLButtonElement>(null);
  const [outfitOpen, setOutfitOpen] = useState(false);
  // Focus lands on Pet whenever a dog's card opens (folded); the card's description reads the two lines.
  useEffect(() => {
    setOutfitOpen(false);
    pet.current?.focus();
  }, [dog.id]);
  // Escape puts the card away wherever focus is: a touch on the scene can move focus off the card.
  // Escape goes to the topmost thing only. While a modal <dialog> is open over the card (the
  // settings sheet, the rotate note), the browser sends that dialog its close request, so the
  // card stays as it is. The key is never cancelled here: a cancelled Escape keydown also
  // cancels a dialog's close request, which would leave the sheet open.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (modalOpen(document)) return;
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <section
      class="nd-dog-card"
      role="dialog"
      aria-labelledby={titleId}
      aria-describedby={linesId}
      data-testid="dog-card"
      data-dog={dog.id}
    >
      <div class="nd-dog-card-head">
        <DogMark src={dog.mark} size="large" />
        <h2 id={titleId} class="nd-title">{dog.name}</h2>
        <button
          type="button"
          class="nd-icon-button"
          data-variant="plain"
          data-testid="dog-card-close"
          aria-label={s.dogCard.close}
          onClick={onClose}
        >
          <X />
        </button>
      </div>
      <div id={linesId} class="nd-dog-card-lines" hidden={outfitOpen}>
        <p data-testid="dog-card-mood">{s.dogCard.mood(dog.name, s.moods[dog.mood])}</p>
        <p data-testid="dog-card-want">{dog.want ? s.wants[dog.want](dog.name) : s.dogCard.settled(dog.name)}</p>
      </div>
      <div class="nd-actions" hidden={outfitOpen}>
        <button ref={pet} type="button" class="nd-button" data-testid="dog-card-pet" onClick={() => onPet(dog.id)}>
          <PET_ICON aria-hidden="true" />
          {s.dogCard.pet}
        </button>
        <button type="button" class="nd-button" data-variant="outline" data-testid="dog-card-call" onClick={() => onCall(dog.id)}>
          <CallIcon aria-hidden="true" />
          {s.dogCard.call}
        </button>
      </div>
      {dog.outfits.length > 0 && <OutfitChoice dog={dog} open={outfitOpen} onOpenChange={setOutfitOpen} onOutfit={onOutfit} />}
    </section>
  );
}

/**
 * Whether a modal <dialog> is open. Every <dialog> in the app is shown with showModal() (see
 * useModal); the card itself is a plain section, so it never counts.
 */
function modalOpen(doc: Document): boolean {
  return doc.querySelector('dialog[open]') !== null;
}

/** The outfit in one line, unfolding to the choice; folded again for each dog shown. */
function OutfitChoice({ dog, open, onOpenChange, onOutfit }: {
  readonly dog: DogChip;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onOutfit: (dog: DogId, choice: OutfitChoice) => void;
}) {
  const options = outfitOptions(dog);
  const current = options.find((option) => option.id === dog.outfit)?.label ?? options[0]?.label ?? '';
  return (
    <details
      key={dog.id}
      class="nd-dog-card-outfit"
      data-testid="dog-card-outfit"
      open={open}
      onToggle={(event) => onOpenChange(event.currentTarget.open)}
    >
      <summary>
        <span>{s.dogCard.outfitNow(current)}</span>
        <ChevronDown class="nd-dog-card-chevron" aria-hidden="true" />
      </summary>
      <Choices legend={s.dogCard.outfit} value={dog.outfit} options={options} onChange={(choice) => onOutfit(dog.id, choice)} />
    </details>
  );
}
