/**
 * The stops between legs of The Getaway: who is waiting past each county line,
 * and what they want. This is where the game shows what the liquor trade ran
 * on — bought lawmen, brothels, poison, and men who collect.
 *
 * Every choice trades crates already delivered (the score) against heat on the
 * road ahead, or the other way round. Nothing here touches the server.
 */
import { rng } from './road'
import type { ArcadeRun } from './arcade'

export interface StopChoice {
  label: string
  /** What it costs or pays, shown on the button. */
  terms: string
  /** Crates added to (or, if negative, taken from) what has been delivered. */
  crates?: number
  /** Heat added to (or, if negative, taken off) every leg from here on. */
  heat?: number
  /** Multiplies what each crate delivered on the next leg is worth. */
  nextCrateValue?: number
  /** What happens, told after the choice is made. */
  outcome: string
}

export interface Stop {
  id: string
  place: string
  /** Who is waiting; names the portrait. */
  speaker: string
  /** A portrait under /characters/stops/. */
  portrait: string
  scene: string
  choices: StopChoice[]
}

export const STOPS: Stop[] = [
  {
    id: 'madam',
    place: "Miss Opal's, above the feed store",
    speaker: 'Miss Opal',
    portrait: '/characters/stops/madam.jpg',
    scene: "The piano is out of tune and nobody is listening to it. Miss Opal's girls know every deputy in three counties by his first name and his worst habit, and Opal sells that as readily as anything else in the house.",
    choices: [
      { label: 'Buy the patrol schedule', terms: '3 crates · heat −15', crates: -3, heat: -15,
        outcome: 'A girl called Ruby recites the night shift from memory, including which deputy cries. You leave knowing which roads are empty and wishing you knew less.' },
      { label: 'Sell her the good stuff at house prices', terms: '+4 crates · heat +10', crates: 4, heat: 10,
        outcome: "Opal pays double and pours it for a county judge within the hour. He talks. They all talk, here; it is what they pay for." },
      { label: 'Tip your hat and drive on', terms: 'No change',
        outcome: 'Ruby watches you go from the upstairs window. She has seen a great many men leave in a hurry. Most of them come back.' },
    ],
  },
  {
    id: 'deputy',
    place: 'The county line, one lantern',
    speaker: 'Deputy Voss',
    portrait: '/characters/stops/deputy.jpg',
    scene: "Deputy Voss is leaning on a patrol car with the engine off. He doesn't reach for his gun. He reaches for his notebook, which is worse. \"Road tax,\" he says. \"Voluntary.\"",
    choices: [
      { label: 'Pay the man', terms: '4 crates · heat −20', crates: -4, heat: -20,
        outcome: 'He loads the crates into the patrol car himself and radios that the road is clear. He will want more next month. They always want more next month.' },
      { label: 'Tell him where to put his notebook', terms: 'heat +15', heat: 15,
        outcome: "He smiles and writes down your plate, slowly, so you can watch him do it. By the next county every lawman on the road has your description and a reason." },
    ],
  },
  {
    id: 'chemist',
    place: 'A barn that smells of varnish',
    speaker: 'The Chemist',
    portrait: '/characters/stops/chemist.jpg',
    scene: "The man they call the Chemist was a pharmacist until the inquest. He can turn one barrel into two with wood alcohol and burnt sugar. \"Nine times in ten nobody goes blind,\" he says, wiping his hands.",
    choices: [
      { label: 'Cut the next load', terms: 'Next leg pays double · heat +15', nextCrateValue: 2, heat: 15,
        outcome: "It looks right and it pours right. In a week a ward in Toledo will be full of men who can't see, and a federal chemist will start asking whose labels those were." },
      { label: 'Keep it clean', terms: 'No change',
        outcome: 'He shrugs. "Somebody will buy it from me. Somebody always does." He is right, and you know which of your rivals it will be.' },
    ],
  },
  {
    id: 'undertaker',
    place: 'Pruitt & Sons, Funeral Directors',
    speaker: 'Mr. Pruitt',
    portrait: '/characters/stops/undertaker.jpg',
    scene: "Old Pruitt has a hearse, a clean licence, and a customer the Outfit would like moved without a death certificate. \"Nobody stops a funeral,\" he says. \"Nobody looks in the box.\"",
    choices: [
      { label: 'Take the passenger', terms: '+6 crates · heat +20', crates: 6, heat: 20,
        outcome: 'He rides in the back under a tarp. You do not ask his name and you drive very carefully over the bumps. The Outfit pays well and now knows you will do it.' },
      { label: 'Borrow the black crepe', terms: '2 crates · heat −10', crates: -2, heat: -10,
        outcome: 'Pruitt drapes the truck like a cortege. Men take their hats off as you pass. A deputy crosses himself and waves you through.' },
      { label: 'Leave the dead to Pruitt', terms: 'No change',
        outcome: '"Suit yourself," he says. "Everybody rides with me in the end."' },
    ],
  },
  {
    id: 'collector',
    place: 'A diner with one customer',
    speaker: 'The collector',
    portrait: '/characters/stops/collector.jpg',
    scene: "He has a clean collar, a newspaper, and a razor he keeps on the table like cutlery. He works for the people you buy from. \"You've had a good night,\" he says. \"We've had a good night.\"",
    choices: [
      { label: "Pay the Outfit's share", terms: '5 crates · heat −10', crates: -5, heat: -10,
        outcome: 'He counts it without looking up. A word goes down the road that you are a man who pays, and certain patrol cars find somewhere else to be.' },
      { label: 'Tell him the night was slow', terms: 'heat +25', heat: 25,
        outcome: "He folds the paper and finishes his coffee. The Outfit doesn't chase its own trucks. It telephones the sheriff, and lets the county do it for the price of a call." },
    ],
  },
  {
    id: 'revival',
    place: 'A tent revival, by lamplight',
    speaker: 'Reverend Hale',
    portrait: '/characters/stops/revival.jpg',
    scene: "Reverend Hale has four hundred souls weeping in a field and a thirst nobody in the tent knows about. He has also, as it happens, a sermon ready about the sheriff's wife.",
    choices: [
      { label: "Fill the reverend's medicine chest", terms: '2 crates · heat −15', crates: -2, heat: -15,
        outcome: "By Sunday the whole county has heard about the sheriff's wife and the feed salesman. The sheriff spends the week at home with the curtains drawn. His deputies spend it laughing." },
      { label: 'Sell to the congregation out the back', terms: '+5 crates · heat +15', crates: 5, heat: 15,
        outcome: 'The saved buy faster than the sinners. Someone sings, someone hits someone, and a tent pole goes over. Hale names you from the pulpit, which is advertising of a kind.' },
      { label: 'Keep driving', terms: 'No change',
        outcome: "Four hundred voices follow you up the road. It is the nearest thing to a blessing you'll get." },
    ],
  },
  {
    id: 'widow',
    place: "Mrs. Kowalski's kitchen",
    speaker: 'Mrs. Kowalski',
    portrait: '/characters/stops/widow.jpg',
    scene: "Her husband drove for the Outfit until he drove into a river with his hands tied. She runs a blind pig out of the kitchen now, feeds six children on it, and wants credit you both know she can't cover.",
    choices: [
      { label: 'Leave her a few crates on credit', terms: '3 crates', crates: -3,
        outcome: 'She cries, and hates that she does. You will not see the money. One of her boys watches the road for you all the same, the whole night, without being asked.' },
      { label: "Tell her who's asking after her debts", terms: '+3 crates · heat −5', crates: 3, heat: -5,
        outcome: "The Outfit pays a finder's fee. The kitchen is dark when you pass back this way, and the swing in the yard is still. You find you can live with it. That is the part that should worry you." },
      { label: 'Drink the coffee and go', terms: 'No change',
        outcome: 'She wraps you a sandwich for the road. It is the only honest transaction either of you makes tonight.' },
    ],
  },
]

/** The stop past a county line. The same run always meets the same people, and never the same one twice running. */
export function stopFor(runSeed: number, legsCrossed: number): Stop {
  const R = rng((runSeed ^ 0x51a9) >>> 0)
  let last = -1, pick = 0
  for (let i = 1; i <= Math.max(1, legsCrossed); i++) {
    pick = Math.floor(R() * STOPS.length)
    if (pick === last) pick = (pick + 1) % STOPS.length
    last = pick
  }
  return STOPS[pick]
}

/** A choice that costs more crates than have been delivered cannot be taken. */
export function canAfford(run: ArcadeRun, choice: StopChoice): boolean {
  return run.delivered + (choice.crates ?? 0) >= 0
}

/** Settle a choice: crates change hands now, heat follows the driver from here on. */
export function applyChoice(run: ArcadeRun, choice: StopChoice): ArcadeRun {
  if (run.over || !canAfford(run, choice)) return run
  return {
    ...run,
    delivered: run.delivered + (choice.crates ?? 0),
    heatOffset: run.heatOffset + (choice.heat ?? 0),
    nextCrateValue: run.nextCrateValue * (choice.nextCrateValue ?? 1),
  }
}
