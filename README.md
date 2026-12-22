# Alone Again IM

Adam and Jim's Instant Messenger.

- `public/index.html`: the chat window
- `src/index.js`: the connector that passes messages between people
- `src/config.js`: room names and simple settings

No passwords are kept here. They are secrets in the Cloudflare dashboard:
`ROOM_PASSWORD`, `JIM_PASSWORD` and `ADAM_PASSWORD`.
