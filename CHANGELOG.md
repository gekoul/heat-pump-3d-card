# Changelog

## 1.1.0-beta.1

Move the 3D picture and keep the view you like.

- **Move the picture.** Drag with two fingers on a tablet or phone, or with the right mouse button. For example, drag down to bring the model away from the headline numbers. Turning and zooming work as before.
- **Save the view.** The new **Save view** button (a pin on narrower cards) keeps the angle, zoom and position on this device. The card opens there after a refresh, and **Reset view** returns there. Select the button again to forget the saved view.
- **Same starting view for everyone (optional).** In the visual editor, **Default 3D view** copies the view saved on your device into the card. It can also be written in YAML under `camera:`. A view saved on a device wins on that device.
- **Pinching no longer opens a sensor's history by accident.**

Nothing to change in your configuration: without a saved view the card looks as before.

## 1.0.1

Easier to read on tablets and in narrow dashboard columns.

- **The 3D model sits lower on narrower cards.** The back wall no longer covers heat output, COP and electricity, and the empty space at the bottom is used.
- **One status line at the bottom left.** On cards up to 760 px wide, the status badge and the sentence are now a single line beside the buttons (above them on phones), for example "● Heating the house". They no longer hide the outdoor unit and its temperature.
- **Brighter text.** The headline numbers and all labels have stronger contrast, at every card width.
- **No more overlapping labels at half-tablet width.** Cards up to 760 px wide show only the outdoor, flow and return temperatures on the model, as phones already did. Widen the card to see the hot water, buffer and room labels.

Nothing to change in your configuration.
