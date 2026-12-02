# Clock

A static web app with **Alarms**, **World Clock**, **Timers**, a **Stopwatch** and a customizable **full-screen Clock**. Plain HTML, CSS and JavaScript: no build step, no dependencies.

- **Desktop:** left navigation rail, multi-column layouts, dialogs for editing.
- **Phone / tablet:** bottom navigation, bottom sheets.

## Full-screen clock

Open the **Clock** tab and press the expand button (or press `F`, or double-click the clock).

In full screen the controls fade out after a few seconds. Move the mouse or tap to bring them back; the sliders button opens the settings drawer and `Esc` exits.

Customization (saved in your browser):

| Group | Options |
| --- | --- |
| Style | Digital, Analog, or Both |
| Theme | 8 presets, or pick your own background / text / accent colors, optional gradient |
| Font | Modern, Condensed, Mono, Digital, Serif |
| Size | 30–100% |
| Time | 12 / 24-hour, any time zone, seconds, AM/PM, blinking colon, date, next alarm |
| Analog face | Numerals, tick marks, smooth seconds hand |
| Display | Keep screen awake, burn-in protection (slow drift) |

## Host it on GitHub Pages

1. Create a repository and upload `index.html`, `style.css`, `app.js` and this README to the root.
2. **Settings → Pages → Build and deployment → Deploy from a branch**, choose `main` and `/ (root)`, then **Save**.
3. After a minute it is live at `https://<your-username>.github.io/<repo-name>/`.

## Notes

- Alarms, cities, timer, stopwatch and clock settings are stored in `localStorage`.
- Alarms and timers only ring while the page is open (a static site can't run in the background). Browsers also need one click or tap on the page before they allow sound.
- Fonts (Barlow Condensed, Roboto Flex, Roboto Mono, Orbitron, Playfair Display) load from Google Fonts.
