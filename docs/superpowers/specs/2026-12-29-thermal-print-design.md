# Bigger print on the thermal printer

Date: 2026-12-29. Approved in conversation.

## Why

The shop prints the measurement sheet on a thermal printer and the text is too small to work from. The printer stays the same.

The slip page has one paper size, `@page { size: A5 }`. A5 is 148 mm wide and an 80 mm roll prints about 72 mm, so the page
is most likely shrunk to about half: a measurement drawn at 15 pt comes out near 7 pt, its label near 4 pt. These sizes are
calculated from the code, not measured on the shop's printer.

## Goal

The karigar reads every measurement on the roll at arm's length. The owner picks the paper once and can make the text larger.

**Not goals:** driving the printer directly (ESC/POS), a different size per order or per phone, larger text on A5.

**It has failed if** A5 prints differently from today, a measurement is cut off or broken in the middle of a number, or the
roll feeds a long blank tail.

## Approaches

| Approach | Trade-off |
| --- | --- |
| **Real roll layouts, picked in shop settings (chosen)** | Set once for every phone. Needs a small migration before the code goes live. |
| Same, remembered on each phone | No migration, but set again on every phone and lost with the browser's data |
| Only enlarge the A5 text | Still shrunk by half on the roll, and spoils A5 |

## Settings → Slip print & share

- **Paper:** A5, 80 mm, 58 mm. A5 is the default, so nothing changes until the shop picks a roll. The roll is probably 80 mm
  (3 inch); 58 mm is there in case it is not.
- **Text size:** Normal, Large, Extra large. Large is the default. Shown only for a roll, because A5 does not use it.

## On the roll

| Text size | Label | Value | 80 mm | 58 mm |
| --- | --- | --- | --- | --- |
| Normal | 10 pt | 16 pt | 2 per row | 2 per row |
| Large | 12 pt | 22 pt | 2 per row | 1 per row |
| Extra large | 14 pt | 28 pt | 1 per row | 1 per row |

- Printed width: 72 mm on the 80 mm roll, 48 mm on the 58 mm roll. Other text grows with the text size.
- Two per row: the label above its value. A value longer than 7 characters (6 on the 58 mm roll) takes the whole row, so nothing is split.
  One per row: the label on the left, the value on the right.
- All text and lines are solid black, since thermal printers print grey faintly.
- The page is as long as the slip, so no blank tail.
- The bill uses the roll too: the item name on its own line, then quantity × rate and the amount below it. It says what the
  A5 bill says.
- The screen shows the slip at its printed size. Share sends what is on the screen, so with a roll picked the shared picture
  is the roll slip.

## Check with the shop

How the printer's own app treats the paper size cannot be tested here. Before relying on it, print one slip. If it is still
small, pick the 80 mm paper in the phone's print screen too.

## Left to the builder

File layout, names, and how the page length is measured.
