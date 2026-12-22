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

/** Something the driver can say to whoever is waiting, and what they say back. Talk is free: it changes nothing but what you know about them. */
export interface StopLine {
  ask: string
  reply: string
}

export interface Stop {
  id: string
  place: string
  /** Who is waiting, as they would be named in a speech bubble. */
  speaker: string
  /** A portrait under /characters/stops/, once one exists. */
  portrait?: string
  scene: string
  /** What they say when you walk in. */
  greeting: string
  talk: StopLine[]
  choices: StopChoice[]
}

export const STOPS: Stop[] = [
  {
    id: 'madam',
    place: "Miss Opal's, above the feed store",
    speaker: 'Miss Opal',
    portrait: '/characters/stops/madam.jpg',
    scene: "The piano is out of tune and nobody is listening to it. Miss Opal's girls know every deputy in three counties by his first name and his worst habit, and Opal sells that as readily as anything else in the house.",
    greeting: "Wipe your boots. You're one of the drivers. I can smell the road on you, and the fear. Sit. Nobody here bites unless it's paid for.",
    talk: [
      { ask: "What do your girls actually hear?",
        reply: "Everything. A man who has paid to be listened to will say what he wouldn't tell a priest. Payroll days. Which deputy is on the take and which one is on the bottle. I write it down. I have a ledger that could hang this county twice." },
      { ask: "How does a woman end up running a house like this?",
        reply: "I was fifteen and a foreman's wife sold me the idea it was a laundry. I learned the trade from the bed up. Now I own the building and the foreman's son owes me money. That is the whole of my religion." },
      { ask: "Who's Ruby?",
        reply: "Ruby is nineteen, from a farm the bank took. She is saving for a train ticket and she will never buy it, because the sheriff likes her and I can't afford for her to leave. Don't look at me like that. You deliver the thing that keeps them all coming." },
    ],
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
    greeting: "Evening. Nice night for a drive. Heavy on the springs, aren't you? No, don't get out. I do my best talking through a window.",
    talk: [
      { ask: "What does the county pay you, Voss?",
        reply: "Eighty a month and a funeral if I earn it. I've got a wife who coughs and a doctor who wants cash. You people didn't corrupt me. You just showed up with the only money in fifty miles." },
      { ask: "And if I report you?",
        reply: "To who? The sheriff takes half of what I take. The judge drinks what you carry. Son, I am not the crack in the system. I'm the system working exactly as built." },
      { ask: "Ever turn down a bribe?",
        reply: "Once. Kid your age, first run, offered me his whole load, crying. I let him go for nothing. They found him a week later in a culvert. Somebody less sentimental had stopped him. So now I take the money. It's kinder." },
    ],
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
    greeting: "Don't touch that drum. Or do, I'm not your mother. You'll want to hear the offer, they all want to hear the offer.",
    talk: [
      { ask: "Why did they take your licence?",
        reply: "A woman came to my counter for something to end a pregnancy. I gave her what the book said. The book was wrong, or I was. There was an inquest. Her husband sat in the front row. After that, poisoning strangers by the barrel felt like a step up, morally." },
      { ask: "What does wood alcohol do to a man?",
        reply: "First he's drunk, same as any other. Then a day later his eyes go, like a lamp turned down. Sometimes his kidneys, sometimes everything. The government puts it in industrial alcohol on purpose, you know. They'd rather we died than drank. I'm only finishing what they started." },
      { ask: "Do you drink your own?",
        reply: "God, no. I drink Canadian. I'm a chemist, not an idiot." },
    ],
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
    greeting: "Come in, come in, mind the trestle. Don't be squeamish. They're the only clients I have who never complain. I have a proposition, and a gentleman in the cold room who's in no hurry.",
    talk: [
      { ask: "Who's the passenger?",
        reply: "He kept books for the Outfit and then kept a second set for himself. They'd like him found two counties over, by a river, looking careless. I'm paid not to know his name. I know it anyway. I buried his mother." },
      { ask: "Business good?",
        reply: "Never better. Bad liquor, bad roads, bad tempers. I used to do one a week, mostly the old. Now it's young men with holes in them, and I've had to hire a boy. Prohibition's been very kind to the trade." },
      { ask: "Doesn't it trouble you?",
        reply: "I've washed four thousand bodies, son. Saints and wife-beaters. They weigh the same. Whatever you think you're carrying on your conscience, I promise you it won't show." },
    ],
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
    greeting: "Sit down. Have the pie, it's the only thing here that won't hurt you. I'll be brief. I'm always brief.",
    talk: [
      { ask: "What's the razor for?",
        reply: "My father was a barber. He taught me a man holds very still when there's a blade near his throat, and tells the truth. I find it saves time. I haven't had to open it in a month. People have been reasonable." },
      { ask: "What happens to drivers who don't pay?",
        reply: "The first time, a hand. A driver needs two, so he learns. The second time we visit his people. I don't enjoy that part. I do it properly, which is not the same as enjoying it." },
      { ask: "You ever think of getting out?",
        reply: "Out to what? I've a daughter at a convent school who thinks I sell insurance. In a way I do. Eat your pie." },
    ],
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
    greeting: "Brother! You come in the dark like Nicodemus. Step behind the canvas, out of the light. The Lord sees us, but the deacons needn't.",
    talk: [
      { ask: "You preach against drink every night.",
        reply: "And I mean every word while I'm saying it. That's the gift. A man can't sell damnation unless he's got some on him. Pour me three fingers and I'll give you a sermon that empties every pocket in that tent." },
      { ask: "Where does the collection plate go?",
        reply: "The Lord gets his share. So does a woman in Memphis, and a second woman in Tulsa who believes she's the only one. And a doctor, lately. The Spirit moves me in ways that are expensive to cure." },
      { ask: "What do you have on the sheriff's wife?",
        reply: "She came to me for counsel, weeping. I counselled her. Then the feed salesman counselled her. Confession is sacred in the Roman church, brother, but I'm a Baptist." },
    ],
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
    greeting: "You're the new driver. Sit, you look hungry. Don't mind the children, they know not to see things. I'll ask you plainly, because I've no time to ask any other way.",
    talk: [
      { ask: "What happened to your husband?",
        reply: "Stan skimmed two cases to pay for our youngest's medicine. Two cases. They tied his hands with his own belt and put the truck in the river with him in it. Then they sent flowers. A big wreath. I sold it." },
      { ask: "Why not leave?",
        reply: "With six children, to where? I can't read English. I can cook and I can keep my mouth shut, and in this town that's enough to run a kitchen that sells gin. I pay the same men who killed him. Every week. I smile when I do it." },
      { ask: "Are the children all right?",
        reply: "The oldest is twelve. He runs bottles to the mill gate and he's quick. Last week he asked me what a truck costs. I hit him. Then I cried. He's going to end up like you, and I can't stop it." },
    ],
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
