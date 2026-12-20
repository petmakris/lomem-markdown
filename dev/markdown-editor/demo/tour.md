---
title: A week at Northbank harbour
owner: Harbour office
---

# A week at Northbank harbour

![The harbour at sunrise](pictures/harbour.svg)

This page is a demo. Every name in it is invented, so **change anything you like**: click a word and type.
It has *slanted text*, `code`, ~~old text~~, a [link with words](https://en.wikipedia.org/wiki/Harbor) and a bare
address, https://commons.wikimedia.org/wiki/Category:Harbours?uselang=en, which shows only its site.

## Try this

- [ ] Tick this box
- [ ] Click in the table below, then press `Tab` and `Enter`
- [ ] Click a link and change its address in the small field
- [ ] Select a few words and press `Cmd+B`
- [ ] Press `Cmd+/` to see the raw Markdown, and again to come back
- [x] Open this page

## What happened

- **Monday, the long ship.** The *Ledger Star* came in at six with 42 crates on board. The pilot asked for a second
  boat, because the wind had turned in the night and the gate is narrow.
  https://example.com/log/2026/monday/the-long-ship
- **Thursday, the busy day.** Four ships in one tide, which is the most this year:
  - the first two shared the north quay
  - the third one waited outside for an hour
  - the last one left its crates with Acme
- **Sunday, nothing.** Only the small boats went out.

![Crates moved on each day](pictures/crates.svg)

## The timeline

Each item ends with where it comes from. *Harbour log* is the office's own book, and *radio* is a recorded call.

### [22 Jun – 31 Jul · The new pilot](harbour-log.md#the-new-pilot)

- The office looked for a second pilot and found one in July. She starts on 1 Aug, and on
  [31 Jul](harbour-log.md#31-jul) she took the *Ledger Star* through the gate with nobody helping. *harbour log, radio*

### [21 Aug – 15 Sep · The crane repair](harbour-log.md#the-crane-repair)

- Acme hands over three reports in one line, one of them empty, and the crane stops for three weeks.
  *letters, harbour log*

- [14 Sep](harbour-log.md#14-sep): the crane is back one day before the big tide. The crew asks for a slow start: "we
  would rather be late than sorry". The office calls the plan ["way too careful"](harbour-log.md#the-crane-repair),
  and they agree on half the load until Friday. The last ship comes in at midnight, and its captain says only
  "finally". *harbour log, radio, letters*

### [About 1 – 28 Oct · The storm weeks](harbour-log.md#the-storm-weeks)

- About 1–3 Oct: the wind closes the north gate twice, and two ships turn back. *radio*

- [9 Oct](harbour-log.md#9-oct): the office asks why the east light was off, and the answer comes within the hour.
  *radio, harbour log*

- [15 Oct](harbour-log.md#15-oct): seven people meet about the light. It gets its own battery, and the old pilot keeps
  the key. *letters*

## The ships

| Ship | Crates | Arrived | Gate | Notes |
|:--|--:|:-:|---|---|
| **Ledger Star** | 42 | Mon | North | Needs [two boats](https://example.com/boats) |
| Acme Runner | 96 | Thu | East | ~~Late~~ on time |
| Little Wren | 18 | Sun | East | `no crane` |

### The order of work

1. Open the gate one hour before the tide.
2. Bring the pilot out, with:
   1. a radio
   2. the paper map
3. Close the gate, and write the time in `notes/tide.md`.

## Boxes

> [!NOTE]
> The office opens at seven. ![flag](pictures/flag.svg) A blue flag means the gate is open.

> [!TIP]
> Ships that call ahead wait half as long.

> ⚠️ The east crane lifts 20 tons until it is repaired.

> ⛔ **No entry on Thursday night.** The divers are in the water:
>
> - from ten until two
> - on both sides of the gate

> A harbour is a road that has agreed to stand still.
> — an old pilot

## Code

```js
// The next tide after now
const next = tides.find((t) => t.at > Date.now());
console.log(`Gate ${next.gate} opens at ${next.time}`);
```

```python
def free_places(quay: list[Ship], length: int = 400) -> int:
    """Metres that are still free at the quay."""
    return length - sum(ship.length for ship in quay)
```

---

# Pictures from text

Click a diagram or a formula, and its code opens beside it.

## A diagram

```mermaid
flowchart LR
  Ship --> Pilot --> Gate --> Quay
  Gate -- storm --> Wait
```

## A formula

The depth at the gate is $d = h + t \cdot \sin(\omega x)$, where $h$ is the depth at low tide. Over a whole day:

$$
\bar{d} = \frac{1}{24} \int_0^{24} \left( h + t \cdot \sin(\omega x) \right) dx
$$

## A footnote

The north gate is the oldest one,[^gate] and its light is the youngest.[^light] Click a number to go to its note, and
the note's number to come back.

[^gate]: It was built before the lighthouse.
[^light]: The lamp was changed in March, see the [harbour log](harbour-log.md).

## A part that folds

<details>
<summary>The long list of rules</summary>

- Keep left.
- Keep slow.
- Keep the radio on, **also at night**.

| Ship | Quay |
|---|---|
| Northbank | 2 |
| Acme | 5 |

<details>
<summary>And in a storm</summary>

Stay at the quay until the wind is below six.

</details>

</details>
