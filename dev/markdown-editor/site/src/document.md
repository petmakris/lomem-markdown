# A week at Northbank harbour

![The harbour at sunrise](media/harbour.svg)

Click anywhere and type. This is the **editor itself**, with *slanted words*, `code` and a [link](https://en.wikipedia.org/wiki/Harbor).

- [x] Open this page
- [ ] Tick this box
- [ ] Click a cell in the table, then press `Tab`

| Ship | Crates | Arrived |
|:--|--:|:-:|
| **Ledger Star** | 42 | Mon |
| Acme Runner | 96 | Thu |
| Little Wren | 18 | Sun |

> [!TIP]
> Ships that call ahead wait half as long.

```mermaid
flowchart LR
  Ship --> Pilot --> Gate --> Quay
  Gate -- storm --> Wait
```

The depth at the gate is $d = h + t \cdot \sin(\omega x)$, with $h$ the depth at low tide.

```js
// The next tide after now
const next = tides.find((t) => t.at > Date.now());
```
