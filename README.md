# Alone Again IM

Adam and Jim's Instant Messenger.

- `public/index.html`: the chat window
- `src/index.js`: the connector that passes messages between people
- `src/config.js`: room names and simple settings
- `src/bots.js`: the imaginary friends
- `src/icons.js`: buddy icons and picture uploads
- `src/push.js`: alerts for minimized apps

No passwords are kept here. They are secrets in the Cloudflare dashboard:
`ROOM_PASSWORD`, `JIM_PASSWORD` and `ADAM_PASSWORD`.

## The "Get AAIM" page

`public/get.html` is served at `/get`. It has the open button and the Home Screen steps, and is made to be embedded in Google Sites.
