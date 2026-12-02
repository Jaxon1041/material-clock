# Clock

A tiny static web app with four tools: **Alarms**, **World Clock**, **Timers** and a **Stopwatch**. Plain HTML, CSS and JavaScript, with no build step and no dependencies.

## Host it on GitHub Pages

1. Create a new repository and upload `index.html`, `style.css`, `app.js` and this README to the repo root.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`, then **Save**.
4. After a minute your site is live at `https://<your-username>.github.io/<repo-name>/`.

## Notes

- Alarms, cities, timer and stopwatch state are saved in your browser's `localStorage`.
- Alarms and timers only ring while the page is open (a static site can't run in the background). Browsers also need one tap on the page before they allow sound.
- Fonts (Barlow Condensed, Roboto Flex, Roboto Mono) load from Google Fonts.
