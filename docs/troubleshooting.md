# When something does not work

Run `walkie doctor` first. It looks at Node, Claude Code, the keys, the projects, the watch, the pairing, the relay and the page in turn,
and says what to do about each thing it misses. The same check is on the page under Settings.

`walkie log` shows what connected and what failed lately, also when walkie was opened at login and has no window. Nothing you said is in it.

## The watch

| What you see | What it means | What to do |
|---|---|---|
| `flash.mjs` refuses: "the partition table is not the one walkie expects" | walkie goes into the second of two app slots and never changes the table, so that it cannot harm another firmware. A new S3 comes with another table | upload any small sketch once with the 8 MB layout of the Arduino core, `default_8MB.csv` (in PlatformIO `board_build.partitions = default_8MB.csv`), which replaces what is on it, then run `flash.mjs` again. Not tried on a new S3 yet |
| "Plug in USB and run walkie" | it has no key or no network of its own, so only the cable works | plug it into the PC and start walkie. To use it away from the PC, pair it and give it a Wi-Fi network |
| "No Wi-Fi" | none of its networks is in reach, or the password is wrong | `walkie wifi list` shows the names it knows, and `walkie wifi add <name>` adds one. A phone's hotspot counts too |
| "The relay is down" | it has Wi-Fi, but the relay does not answer | `walkie doctor` asks the relay as well. Look at the relay's log when it says the same |
| "Run walkie on the PC" | it has reached the relay, and no walkie is there | start walkie on the PC. When it runs, compare the relay of both: walkie says so in the console when they differ, with the command that mends it |
| the console says no walkie is found, though it is plugged in | another program holds the port, or the cable only charges | close other programs that read the port, such as a serial monitor, and try another cable |
| it is locked and the pattern is forgotten | the key lock opens only with its pattern, or from the paired PC | stop walkie, then run `walkie unlock` |
| the picture is upside down | "Other wrist" is on | say "other wrist off", or switch it off in the watch's settings under "Screen" |
| it says that its firmware is too old, or a list comes as plain text | walkie on the PC is newer than what is on the watch | the page says so under Settings as well. `node tools/flash.mjs` in the checkout writes the new firmware, after you have read what it says |

## Speaking and listening

| What you see | What to do |
|---|---|
| "I did not catch that" every time | hold the front key while you speak and let go after the last word. The bars on the screen have to move with your voice |
| "Speech recognition cannot be reached" | the PC has no internet, or the provider is down. What you said is kept and heard later. `walkie doctor` checks the keys |
| "There is no key for speech recognition yet", or it was turned down | `walkie setup` asks for the keys, and `walkie doctor` tries them. Restart walkie after a change |
| it hears, but one word is always wrong | press "Heard wrong" under your sentence on the page and correct it. Walkie remembers the word |
| a beep instead of a voice | no provider could speak. The console names the reason: no key, no credit or no network |
| nothing is said, but the text is there | the voice is off, it is quiet hours, or the volume is down. Say "speak again" or look in the settings of the page |

## Claude

| What you see | What to do |
|---|---|
| "claude does not run" | install Claude Code, then run `claude` once in a terminal to log in |
| the folder of a project is not there | it was renamed or moved, or its drive is not connected. The watch shows where walkie looks. `walkie projects remove <name>` and `walkie projects add <folder>` give it the new place |
| "cannot be saved" on the watch | the disk is full, or walkie may not write in its folder. Do not restart yet: make room, and the next change saves reminders, notes and settings again. What was said meanwhile is missing from the history |
| a request on the watch went away by itself | it was not answered within 55 seconds, and that is a no. Say "ask me again" |
| everything is asked on the wrist | that is how it starts. `walkie rules` keeps answers for what you always allow |
| an allow rule does not work | allow rules start switched off (`walkie rules on`), and a risky call is asked about in any case |
| it answers as if it had forgotten everything | a new conversation was started, or another one is open. Say "previous conversation" |

## The page and the phone

| What you see | What to do |
|---|---|
| the page does not open | the console prints its address when walkie starts. If the port was taken, it is another one than usual |
| the phone cannot open the link | the phone has to be in the same Wi-Fi as the PC. Windows may ask whether Node may accept connections: allow it for private networks |
| "This link no longer works" on the phone | the link was renewed or everything was tightened. Show the QR code again from the watch or the page |
| a sentence has no "Try it" on the phone | what concerns the PC and how the watch sounds and looks can be said on the PC's page and to the watch only |

## Starting afresh

- `walkie restore` lists the backups of your settings that walkie makes every day.
- A settings file that cannot be read is kept beside the new one, with `.damaged` after its name.
- `walkie pair --forget` takes the pairing off the watch and this PC. `walkie lost` is for a watch that is gone.

If none of this helps, run the check on the page and press "Copy the result". What was said and answered is not
in it, but it can name your projects and your relay, so read it through before you put it in an issue.
