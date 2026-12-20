# Rocky stand (Galaxy S8+)

![Rocky stand preview](preview.png)

A desk stand that turns the phone into Rocky's face. The base is a low-poly, five-sided boulder
(his carapace) on five stubby legs with three-toed feet, and it holds the phone in landscape.

| File | |
|---|---|
| `rocky_stand.stl` | Ready to print (S8+, no case) |
| `rocky_stand.scad` | Editable source ([OpenSCAD](https://openscad.org), free): change the phone size, case thickness, tilt or name |

**Size:** 158 × 110 × 72 mm. It fits a Bambu A1 mini (180 mm bed) and anything bigger. About 150 g of
filament.

## Designed for the S8+

- **Ends left free:** the phone sticks out past both ends of the cradle, so the **USB-C cable,
  speaker and microphone** stay free whichever way round you put it. That matters for the wake word.
- **Buttons not pressed:** the phone rests on **two pads near its ends**, with a 2.5 mm channel
  between them. The volume, Bixby and power buttons on the long edges don't get pressed.
- **Cooling:** the back plate has tall vent slots that let heat out, which helps the battery.
  Their pointed tops print without bridging.
- **Tilt and lip:** tilted back 22°, which suits a desk. The front lip covers only 6 mm of the
  screen edge.

## Print settings

- **Material:** **PETG** recommended. A charging phone gets warm, and PLA can slowly sag. PLA is
  fine if the phone stays cool.
- **Orientation:** as exported. Flat bottom down, no rotation.
- **Supports:** **none needed.** Every overhang is 45° or less, so you shouldn't get a "floating
  cantilever" warning.
- **Layers and walls:** 0.2 mm layers, 3 walls, 15–20% gyroid infill.
- **Brim:** set **Brim type → Outer brim only**, 3–5 mm. It helps the little toes stick to the
  bed. Peel it off afterwards.
- **Time:** about 2¾ hours on a Bambu P2S at 0.16 mm, about 110 g of PLA.

## Using a case, or another phone

1. Open `rocky_stand.scad` in OpenSCAD.
2. Change the values at the top (or use **Window → Customizer**):
   - `case_t`: your case's thickness per side, e.g. `1.5`
   - `phone_w`, `phone_h`, `phone_t`: for a different phone
   - `tilt`: leaning angle; `name_text`: the engraved name
   - `rock_seed`: a differently shaped rock
3. **F6** (Render), then **File → Export → STL**.

Before a 6-hour print, check the fit: in your slicer, cut out just the cradle's middle section
and print that strip, then make sure the phone slides in snugly.

## Uploading to MakerWorld

Upload `rocky_stand.stl` (or a 3MF from Bambu Studio with your settings) and `preview.png`. The design is
your own, so you can publish it, but note that it's inspired by *Project Hail Mary*.
