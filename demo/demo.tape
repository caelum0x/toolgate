# Rendered with vhs (https://github.com/charmbracelet/vhs). Every frame is the real CLI
# talking to the live service; nothing is faked. Run from the repo root:
#   TOOLGATE_KEY=sk-t0-... vhs demo/demo.tape
Output docs/demo.gif
Output docs/demo.mp4

Require node

Set Shell "bash"
Set FontSize 18
Set FontFamily "Menlo"
Set Width 1280
Set Height 720
Set Padding 20
Set Theme "Catppuccin Mocha"
Set TypingSpeed 22ms
Set PlaybackSpeed 1.25
Set Framerate 30

Hide
Type `toolgate() { node bin/toolgate.mjs "$@"; }; clear`
Enter
Sleep 300ms
Show

Type "toolgate tools --free"
Sleep 300ms
Enter
Sleep 3.6s

Type "clear"
Enter
Type `toolgate call knowledge.wikipedia.summary title="Model Context Protocol"`
Sleep 300ms
Enter
Sleep 3.6s

Type "clear"
Enter
Type `toolgate call geo.geocode.nominatim q="Brandenburger Tor, Berlin" limit=1`
Sleep 300ms
Enter
Sleep 3.4s
