# Cozy tidy-up game: design

Status: approved 1 January 2027, with help limited to hint and undo. Working title only; the real name is still to be chosen.

"My call" marks a decision made for you that you can overrule.

## What this is and why

A calm, ad-free phone game about tidying cluttered rooms by finding items and sorting them into bins. It is inspired by Tidy House, with the same standard of illustration and feel, but its own art, name and levels.

Assumed purpose (please correct): a game for you to enjoy first, without ads or pressure, that could be released later.

## Goals

- Art that looks professionally illustrated and consistent across every item and room.
- Every tap feels good: quick, soft and satisfying.
- A real chance of losing, but every level can be won without using help.
- Works offline and never interrupts the player.

## Not in the MVP

App Store release, accounts, cloud saves, room decorating, daily levels, background music.

## Planned for later

- **Vibration.** Safari does not offer the standard vibration feature to web games, so on iPhone this comes with an App Store version. The game will announce moments such as "item landed", "bin complete" and "level lost" in one place, so vibration can be added without reworking the rules.

## What would make it a failure

- Items that look like they came from different artists.
- Difficulty that feels designed to frustrate, as in games that sell a way out.
- Anything traceable to Tidy House's own artwork, logo or layouts.

## How a level plays

1. The room appears, full of overlapping items. Three labelled bins sit at the top with counts such as "Car Keys 2/6". Below them is a 7-slot tray.
2. Tapping an item that belongs in an open bin sends it there.
3. Tapping any other item puts it in the tray.
4. A full bin closes and slides away. The next bin arrives and pulls in any matching items from the tray.
5. Near the end there may be only two bins or one.
6. When the last item is sorted, the clean room is revealed.

Each category appears in one bin per level, and its item count equals the bin total (5 to 9).

### Losing

You lose when the seventh tray slot fills. With six items in the tray you can still play on by tapping items that fit an open bin.

The lose screen shows how many items were left, with **Try again** and **Back to rooms**. Trying again is instant and uses the same layout, so what you learned still helps. There are no lives, waiting, payments or ads. Losing costs only that attempt.

### Help

Help must be used before the tray fills; it cannot reverse a loss. Limits are per attempt and reset each time (the numbers are my call, to be tuned at the first finished level).

| Help | Uses | What it does |
|---|---|---|
| Hint | 3 | Glows around one free item that fits an open bin. If there is none, it points to a free item lying on top of one. Asking again while it still glows costs nothing. |
| Undo | 3 | Returns the last tray item to where it was. |

The tray turns amber with two slots left and red with one left, so a loss never comes as a surprise. Restart is always available in settings.

### Tapping

- An item can only be picked up when nothing lies on top of it. A bare touch at the edge, up to a tenth of the item, does not count. Tapping a covered item costs nothing: it shakes, and the items on it stir.
- The topmost item under the finger is chosen, ignoring transparent pixels. A near miss of up to 12 points selects the closest item.
- A second tap on the same spot within 280 ms is ignored, so a double tap never takes two items.
- Items are drawn to the scale of the room. Pinch, or use the zoom button, to look closer (up to 3 times); drag to move around. A hint outside the view brings it into view.
- Rooms are about two and a half screens wide. Drag to slide along; a flick carries on and slows down, and a touch stops it. A level opens with a short slide from one end to the middle. Undo also brings its item into view.
- Taps are never blocked by an animation. Several items can be in flight at once.

## Content

- 3 rooms: living room, hair salon, kitchen.
- 5 levels per room, 15 in total. Levels unlock in order; finished levels can be replayed.
- 30 item types with 3 looks each, 90 item images in all. Images repeat within a level, with small rotations and flips.

| Level in room | Items | Categories |
|---|---|---|
| 1 | about 60 | 7 to 8 |
| 2 | about 85 | 10 |
| 3 | about 125 | 25, five to a box |
| 4 | about 130 | 15 to 16 |
| 5 | about 150 | 18 to 19 |

Difficulty comes from overlap, similar shapes and the order of bins. It never comes from timers or tiny items.

## Screens

- **Rooms:** three illustrated room cards with progress. Opens straight here; there is no login or splash menu.
- **Level:** as sketched below.
- **Room clean:** the tidy room, then Next.
- **Level lost:** items left, Try again, Back to rooms.
- **Settings:** sound, reduced motion, reset progress.

```text
+-------------------------------+
| (gear)               Salon 2  |
|  [Watches] [Keys ] [Gloves ]  |
|  [  4/6  ] [ 5/6 ] [  0/5  ]  |
|  [ ][ ][ ][ ][ ][ ][ ]  tray  |
|                               |
|        cluttered room         |
|        fills the rest         |
|                               |
|     (undo 3)     (hint 3)     |
+-------------------------------+
```

The first level teaches by glowing around one matching item. There is no text tutorial.

## Art

### Style

Warm hand-drawn look, dark brown outlines of even weight, soft two-step shading, light from the top left, a shared palette and one isometric angle.

The chosen sample is `art/style/b-bright.jpg`: bright turquoise, coral, yellow and cream. Rooms are paler and calmer than the items, so the items stand out.

### How it is made

There is no API key. The prompts are in `art/prompts/`; you run them in the Gemini app and attach the pictures.

1. **Style sheet.** Three directions, each showing the same six items and a room corner. You picked the bright one.
2. **Items.** Sheets of nine or twelve items on flat magenta, one type per row and one look per column, listed in `art/salon-sheets.json`.
3. **Rooms.** One tall picture per room, clean and empty. `art/salon-zones.json` marks where clutter may lie.
4. **Cutting out.** `python3 tools/art/import_sheets.py` removes the magenta, checks each item (clean edges, one object, colours close to the palette), fades the room slightly and writes the game files.
5. **Review by eye.** All items are laid side by side and checked in a real level at phone size. Anything off-style is redone.

Screenshots of Tidy House are never sent to the generator as references. The finished game contains only the images.

## Sound and motion

- Soft sounds for tap, tray, bin, bin complete and room clean, made in code so there is nothing to license (my call).
- Items lift, arc and squash slightly on landing. Any tap gets a visible response within 100 ms.
- Reduced motion replaces arcs with short fades.
- Losing gets a gentle sound and a short tray wobble, not a harsh buzzer.
- Vibration is planned for later (see above).

## Approaches

**Where the art comes from**

| Option | Trade-off |
|---|---|
| **AI image generator (you chose this, for now)** | Closest to the target look for a small cost. Needs careful consistency checks. |
| Art drawn in code | Very consistent and free, but visibly simpler. |
| Illustrator or asset pack | Best original result but most expensive, or cheaper but limited in items. |

Because the choice is "for now", art lives in replaceable files. Another artist's images can be dropped in without changing the game.

**How the game is built (my call)**

| Option | Trade-off |
|---|---|
| **Web game added to the home screen** | Playable on your phone straight away, with no store or Mac needed. No vibration on iPhone. |
| Native iPhone app | Best phone integration, but needs a Mac, Xcode and Apple's developer programme before you can share it. |
| Unity or Godot | Strong tools for big games, but a heavier download and slower to change for a 2D game this size. |

Tools: TypeScript, PixiJS for drawing, Vite for building. The same game can be wrapped for the App Store later.

## How it fits together

- **Rules:** bins, tray, help limits, winning and losing. No drawing code, so it can be tested alone.
- **Level data:** one file per level listing the room, item positions, layer order and bin order.
- **Level maker:** places items in allowed areas of a room and proposes a bin order.
- **Even spread:** a layout is rejected when any spot where clutter may lie is too far from the nearest item (`maxBare` in the level's spec).
- **Solver:** plays each level and must find a win without help. It follows the same rule as the player: only items with nothing on top can be picked up. It also plays each level as a casual player, who taps matching items when they can and guesses when they cannot. That player should lose 20% to 60% of attempts at mid-room levels, so losing is a real possibility (my call, tuned in review).
- **Display and sound:** draws the state and plays animations.
- **Saves:** finished levels, the level in progress (including help already used) and settings, stored on the phone.

If a save cannot be read, the game starts fresh instead of crashing. If an image fails to load, the level offers a retry and does not start with missing items.

## Order of work

1. Style sheet: three directions. **You pick.**
2. Level maker and solver, then one finished salon level with final art, sound and motion. **You approve before more is made.**
3. Remaining items, rooms and levels, saving, and installing on the phone.
4. Full testing on your phone.

## Done when

- All 15 levels pass the solver, and filling the tray loses the level every time.
- After the first load, the game opens and plays in airplane mode.
- It runs at 60 frames per second with 110 items on a recent iPhone. This has to be measured on your phone.
- The first download is under 25 MB.
- Someone new finishes level 1 without being told what to do.

## Still open

- The game's name.
- Where it is hosted. Installing it on a phone needs a web address; GitHub Pages is a likely choice. Decide after step 2.

## Left to the builder

Exact item list within the three rooms, item placement, animation curves, sound design and file layout.
