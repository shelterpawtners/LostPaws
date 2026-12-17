# ShelterCARD motion set

Animated and 3D pieces that show the ShelterCARD and its offers as one tool
(issue 610 motion set). Sample names only: no real shelter or business appears
until there is a written agreement (D11, D12).

## In the app

React components in `src/components/sheltercard-motion/`:

- `ShelterCardFolio`: the card is the hard plastic cover of a paper offer
  booklet bound along the top. The card flips up to show its back above the
  booklet; pages flip up the same way. Redeeming closes the card and punches
  it. `edition` sets the booklet's edition line ("New offers this week" by
  default) while the refresh cycle is tested.
- `PunchMoment`: the punch strip with the punch tool and burst.
- `CardDepth`: the card as a 3D slab that sways or turns.

All of them use tokens only and stop moving under `prefers-reduced-motion`.

## Video loops

Square 1080 px loops at 30 fps, in `public/brand/sheltercard/motion/`:

| File                  | Length | Shows                                                |
| --------------------- | ------ | ---------------------------------------------------- |
| `sheltercard-reveal`  | 4 s    | The card turns in and four punches land              |
| `sheltercard-booklet` | 7 s    | The card lifts over the booklet, an offer is punched |
| `sheltercard-punch`   | 5 s    | The punch tool lands on a milestone house            |
| `sheltercard-why`     | 7 s    | Adopt, get the card, redeem offers, get punches      |

Each comes as `.mp4` (H.264), `.webm` (VP9), `-540.webp` (animated),
`-480.gif` (email) and `-poster.webp`.

The scenes in `src/scenes/` are plain SVG driven by a frame number, so the
same markup runs in Remotion and in the browserless renderer.

```sh
cd motion/sheltercard
npm install
npm run render            # all loops through resvg and ffmpeg (needs python3 + fontTools)
npm run studio            # preview in Remotion Studio
npm run render:remotion -- sheltercard-punch out/punch.mp4   # render one with Remotion
npm run showcase          # build the review page into showcase-dist/
```

`npm run render` fails if a colour in `src/tokens.ts` drifts from
`src/design/tokens.css`.
