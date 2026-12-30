# SAKi Core

This program was made with the help of AI. 이 프로그램은 AI를 이용해 제작되었습니다.

Long-term memory for everyday talk with AI. It remembers how things felt, too.

그때의 마음까지 기억하는 AI 대화용 장기 기억 코어

SAKi = Sensitive AI of Kind interaction. · Beta 0.1.0-beta.6 · [한국어](#한국어)

**Made for everyday talk with a friend who remembers you.**

Most AI memory is about finding the right piece of information. This one is about knowing the person. It brings back your earlier talks, so you do not have to explain yourself from the start every time.

> You: Tomorrow's the day.
> AI: The interview? You've been getting ready all week. Get some sleep tonight.
>
> (Made up, to show the idea.)

It was made for Korean first. It works in other languages too, but some things do not yet: see [5](#5-what-does-not-work-yet).

There are two ways to use this beta.

- **Install it in the Claude desktop app**: 1 to 5 below.
- **Call it from your own program or game (API)**: [6](#6-calling-it-from-programs-and-games-api).

## 1. Install

All you need is the Claude desktop app. You do not have to install Node.js or a database. It has been tested on Windows, and not yet on macOS.

1. Download `saki-core-0.1.0-beta.6.mcpb` from the Releases of this repository.
2. In the Claude app, open Settings > Desktop app, then Manage next to Extensions > Advanced settings > Extension Developer > Install Extension…, and pick the file.
3. Memory folder is where your memory is kept. You can leave it empty. Then it uses:
   - Windows: `C:\Users\yourname\SAKiCore`
   - macOS: `/Users/yourname/SAKiCore`
4. **Be sure to** add this line to your personal instructions in Claude's settings. Without it, Claude may not open the memory.

   ```
   Before every answer, call memory_turn of SAKi Core once.
   ```

5. Open a new chat and say "I can't eat shrimp, remember that". If Claude asks whether it may use the tools, allow it. Every message calls a tool once, and tidying a day about ten times, so it is easier to set SAKi Core to Always allow in the app.
6. Open another new chat and ask "What was it I can't eat?"

**We suggest turning off Claude's own memory.** With both on, they can say different things, or Claude's memory can bring up something you asked this one to forget. You can turn it off in the memory part of Claude's settings.

### With Gemini (Antigravity)

On a computer, Gemini can use this memory through Google's Antigravity. You need Node.js 20 or newer.

1. Download the source of this repository and unpack it.
2. In your home folder, make the folder `.gemini/config/plugins/saki-core` and put these two files in it. Change `PATH` to the folder you unpacked, and write it with `/` on Windows too.

   `plugin.json`

   ```json
   { "name": "saki-core" }
   ```

   `mcp_config.json`

   ```json
   {
     "mcpServers": {
       "saki-core": { "command": "node", "args": ["PATH/server/index.js"] }
     }
   }
   ```

3. Add the line from step 4 above to Antigravity's rules.
4. Close Antigravity and open it again. Open a new chat and say "I can't eat shrimp, remember that". Allow the tools when it asks.

If you use the Claude app too, both open the same memory folder. If you chose another folder there, add it here after `args`: `"env": { "SAKI_CORE_FOLDER": "the full path" }`.

### On your own server (over SSH)

The memory can live on your own server, and several computers can share it. Your computer starts the core on the server over SSH, so there is no new port to open and nothing to install on your computer. You need a Linux server that you already reach with an SSH key, with Git and Node.js 20 or later on it.

1. On the server, in your home folder:

   ```
   git clone https://github.com/CaffeineCake/saki-core.git
   ```

2. On your computer, check that this prints a version number without asking for anything. If it says `node` is not found, use the full path that `which node` prints on the server, here and in step 3.

   ```
   ssh -T -o BatchMode=yes NAME@SERVER node --version
   ```

3. In the Claude app, open Settings > Developer > Edit Config and add this to `claude_desktop_config.json`. Change `NAME@SERVER` to yours and `Asia/Seoul` to your time zone; the core uses it to tell one day from the next.

   ```json
   {
     "mcpServers": {
       "saki-core": {
         "command": "ssh",
         "args": ["-T", "-o", "BatchMode=yes", "NAME@SERVER", "TZ=Asia/Seoul node saki-core/server/index.js"]
       }
     }
   }
   ```

   In Claude Code, one line does the same:

   ```
   claude mcp add --scope user saki-core -- ssh -T -o BatchMode=yes NAME@SERVER "TZ=Asia/Seoul node saki-core/server/index.js"
   ```

4. Quit the app fully and open it again. Then do steps 4 to 6 of the installation above.

- Do the same on your other computers and they all use one memory. If the extension from the `.mcpb` file is installed too, turn it off: it has a memory of its own on that computer.
- The memory folder is `SAKiCore` in your home folder on the server. The files are not encrypted, so whoever runs the server can read them. Back up that folder yourself.
- To update, run `git -C saki-core pull` on the server and restart the app.
- **Phones and the web version of Claude cannot use it this way.** They need a server that is open to the internet and has a login, and this repository does not have one. If you need it, try asking the AI you use to build it for you. Never open it to the internet without a login: anyone who finds the address could read your memory. Do not open `server/http.mjs` as it is either; it is made for one computer only.

## 2. Use

| To | Do this |
|---|---|
| Have it remember something | Ordinary talk is saved and remembered by itself. For something you especially want it to keep, say "remember this". |
| Have it not bring something up | Say it your own way: "forget about …", "don't bring that up". Any language works. |
| Have it bring that up again | Say "you can remember … again". If you only say "remember it again", just the last thing you asked it to forget comes back. |
| Find something from before | Just ask. |
| Tidy the days | Open a new chat and say "tidy your memory". |
| Set or change names | Say "my name is …" or "your name is … now". It may also ask in the first chat. |
| Set its personality | Write how it talks and what it is like in `persona.md` in the memory folder. It takes effect in your next new chat. |

### "Forget that"

- The AI you are talking to works out what you mean, and finds the earlier lines by keyword and hides them.
- The AI tells you how many lines were hidden. If it is too many, say something like "you can remember the part about Mom again".
- Once in a while the AI gets it wrong, more often with a lighter model.
- Other lines with the same word can be hidden along with it.
- Something you bring back after its day has been tidied can only be found by searching. It does not return to the lasting memories by itself.
- This does not delete anything from the files. Full deletion is being prepared.

### Its personality (`persona.md`)

This file appears after your first chat. Open it in Notepad (Windows) or TextEdit (macOS) and write **below** the `-->` that ends the note. Anything between `<!--` and `-->` is not read.

### Tidying the days

- It looks back over your talks and picks what to keep for a long time. Only days up to yesterday are tidied.
- Once a day is about right. If you skip some days, the next time carries on from there.
- There is no extra charge, but it uses up some of your Claude usage.
- Saving and searching work without tidying. But when you have asked it to remember a lot of things, the older ones only come up when you ask.

## 3. Where your memory is, and where it goes

- Your memory is kept as ordinary files in the memory folder on your own computer. They are not encrypted, so anyone who uses that computer can open them.
- The program itself does not connect to the internet. But **when Claude reads, searches or tidies the memory, that part goes to Claude (Anthropic) as part of the conversation.**
- Passwords, card numbers, phone numbers, Korean resident numbers and the like are masked before saving, but not every form is caught. Phone numbers are matched mostly by their Korean forms, so a number from another country may be saved as it is. A resident number or bank account number written without dashes looks the same as a tracking number, so it is not masked. Please do not tell it your passwords.

| File | What is in it |
|---|---|
| `lines.jsonl` | The original of every saved line. This is the most important file. A long message is saved in up to three lines of 4,000 characters (12,000 in all). Up to 2,000 lines are saved a day, and it tells you when that is full. The AI's answer right after "forget that" is not saved, nor is any answer in the next 24 hours that contains a forgotten word. |
| `persona.md` | The AI's personality and way of talking. You may change it. |
| `people.json` | The names you and the AI have now, and earlier names and nicknames. This beta knows one user only. |
| `meta.json`, `core/` | Files used for searching and tidying. |
| `*.unreadable-date` | A file that could not be read, moved aside instead of deleted. If all is well, you may delete it. |
| `nature.md` (optional) | Write here what must never change about the AI, and the memories picked while tidying are checked once more in the next chat. It works without this file. |

Please do not keep the memory folder in a synced folder such as OneDrive, iCloud or Dropbox. Files can split into two versions when both sides write at once.

### Checking that it sends nothing

You do not have to take our word for it.

- **Ask your own Claude.** Give it the `core` and `server` folders of this repository and ask "Does this program send anything over the internet?"
- **Look for yourself.** Search those two folders for the parts of Node.js that reach the internet (`node:http`, `node:https`, `node:net`, `fetch`). Only `server/http.mjs` has one, `node:http`. It is for programs and games, it is not in the install file, and it only takes calls from the same computer. It calls no one.

The install file is a zip made from these same files. Rename it to end in `.zip` to look inside.

### Backup and restore

1. Quit the Claude app completely.
2. Copy the whole memory folder somewhere else.
3. To restore, put that folder back in its place while the app is closed.

### Removing everything

1. Remove SAKi Core from Extensions in the Claude app. The memory folder stays.
2. Quit the app, delete the memory folder (`SAKiCore` in your home folder unless you chose another) and empty the trash. Delete any backups you made.
3. What already went to Claude is in Claude's chat history, so delete those chats in Claude.

## 4. New versions

- An extension installed this way **does not update by itself.** Download the new `.mcpb` file and install it again. ([Claude's own guide](https://support.claude.com/en/articles/10949351))
- The memory folder is outside the program, so installing a new version leaves it as it is. We still suggest a backup first.
- Memory files include a format version. A new version reads old files and converts them, and keeps the file from before next to the new one. An old version that meets a newer file stops without changing it, and tells you.

## 5. What does not work yet

- **The last answer of a chat may not be remembered.** In the Claude app, an answer is saved together with your next message. What you said is saved right away.
- **Searching goes by words, not by dates.** Each line carries its date, so the AI can answer "What did I do two days ago?" when that day is already in front of it. To find an older day, add a word from it, like "the trip in May".
- **It is fitted to Korean.** Saving, reading and searching by words work in other languages too, but the measure for shortening promises while tidying is set to the length of Korean text.
- With tens of thousands of lines saved and no `core` folder in the memory folder, the first search can take close to a minute. After that it is fast.
- It is meant for one person. The memory stays on the computer it is installed on; to share it between computers, keep it on your own server. Phones cannot use it.

| Part | State |
|---|---|
| Local install (Claude desktop app) | Beta |
| Your own server (from a computer, over SSH) | Beta |
| ChatGPT | Being prepared |
| Your own programs and games (API) | Beta (on the same computer) |
| Official server | Beta |

## 6. Calling it from programs and games (API)

> **Your server must always decide the room.** One room is the memory of one person and one character. Whoever holds the key can read every room, so in an online game keep the key on the game server only, and let the server pick the room name from who is logged in. If you use a name sent by the player, someone else's memory opens.

You use the same memory as the Claude app does, through five calls over HTTP. All it needs is Node.js 20 or newer, with nothing else to install. You call the AI yourself with your own key. This program never takes an AI key.

### Start it

```
node server/http.mjs
```

When it is ready, it prints one line.

```json
{"url":"http://127.0.0.1:4627","key_file":"C:\\Users\\yourname\\SAKiCoreAPI\\key.txt"}
```

- It opens on the same computer only. Calls from web pages (requests with an `Origin`) are refused.
- The key is made once, kept in `key.txt`, and used from then on. Send `Authorization: Bearer <key>` with every call.
- Memory is kept in `SAKiCoreAPI/rooms/<room>`, apart from the folder of the Claude app. To use the same memory in both, enter that room's folder as the Memory folder in the Claude app.
- Write the character's personality and way of talking in `persona.md` in the room's folder. It appears the first time the room is called.
- Unless you set another place, everything is in `SAKiCoreAPI` in your home folder. (On Windows, `C:\Users\yourname\SAKiCoreAPI`)
- To stop it, press Ctrl+C in its window or end the process. Lines already saved stay, even if it stops suddenly.
- **Calling a room that does not exist makes a new one.** A misspelled name gives no error, just an empty memory.
- To delete one person's memory, stop the program and delete the folder `rooms/<room>`. This cannot be undone.

| Environment variable | Meaning |
|---|---|
| `SAKI_CORE_API_PORT` | The port, 4627 by default. With `0` it picks a free one; read it from the `url` it prints. |
| `SAKI_CORE_API_FOLDER` | The folder for the memory (full path) |
| `SAKI_CORE_API_KEY` | To set the key yourself (16 to 200 letters, digits or signs, no spaces). No `key.txt` is made then. |

### Calls

All are `POST`, and both sides are UTF-8 JSON. A room name is up to 64 lowercase letters, digits, `-` and `_`.

| Address | You send | You get |
|---|---|---|
| `/v1/{room}/read` | nothing | `text` the memory, `seen` |
| `/v1/{room}/log` | `user` what the person just said, `reply` the answer to it, `seen` | `lines` the numbers of the saved lines, `cut`, `seen`, `text` |
| `/v1/{room}/search` | `question`, `words` a list of words | `text` what was found |
| `/v1/{room}/remember` | `text` the request in their own words, and if needed `forget` words to forget, `remember_again` words to remember again, `their_name` the person's name, `your_name` the character's name | `text` what was done |
| `/v1/{room}/tidy` | nothing at first, then `batch` and `answer` | `state`, `batch`, `text` |
| `GET /v1/health` | nothing (no key needed) | `{"ok":true}` |

`cut` lists which side was too long and had its end cut off: `"user"` for what the person said, `"reply"` for the answer, or `[]` if all of it was saved. Up to 12,000 characters are saved at a time.

To try it, save this as `try.mjs` and run `node try.mjs` while the program is running. `me` is the room.

```js
const url = 'http://127.0.0.1:4627', key = 'the key in key.txt';
const call = async (what, body = {}) => (await fetch(`${url}/v1/me/${what}`, {
  method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(body),
})).json();
console.log(await call('log', { user: "I can't eat shrimp", reply: 'Got it.' }));
console.log(await call('search', { question: 'What can I not eat?', words: ['shrimp'] }));
```

An answer always looks like `{"ok":true,"text":"…","notes":[]}`, with the parts above added. `text` is for the AI, to pass on as it is (guidance in English, and the memory). `notes` is for people, for example when a file was damaged. If something fails, you get `{"ok":false,"error":"…","text":"why"}`.

| Status | `error` | Meaning |
|---|---|---|
| 400 | `bad_request`, `room` | The request or the room name is not right |
| 401, 403 | `key`, `forbidden` | Wrong key, or called from a web page |
| 404, 405, 413 | `not_found`, `method`, `too_big` | No such address, not a POST, over 1 MB |
| 422 | `refused` | The text to save is empty or too long (`remember` takes up to 500 characters) |
| 429 | `daily_limit` | The daily limit is full, so it was not saved |
| 500, 503 | `memory`, `busy` | The memory folder cannot be written, or another program is using it |

The daily limit is per room, over the last 24 hours: 2,000 lines from the person, and 100 calls of `remember`.

### One turn of talk, in order

1. When a chat opens, call `read` once and put its `text` in the AI's system prompt.
2. Give the AI `search` and `remember` as tools. Send the tool input as you got it, and give the returned `text` back as the tool result. **"Forget that" only works when the AI calls `remember` with `forget` filled in.** It is best to name the tools `memory_search` and `memory_remember`, as the guidance text does. For their shape, use `TOOLS` in [the example](examples/chat/chat.mjs) as it is.
3. After every answer, send **what the person just said and the answer to it** to `log`. (Not the answer before that.) `remember` must have finished before `log`. If you get no response and send the same thing again within 10 minutes, it is not saved twice. But a very short turn (10 characters or shorter) can be saved twice, because people really do say things like "lol" twice.
4. If the `text` from `log` is not empty, give it to the AI along with the next turn. It is something said in another chat of the same room, or something to pass on. Send `seen` back as it is with the next `log`.

The answer to "forget that" is not saved, so `lines` then holds only what the person said.

### Tidying the days

Call `tidy` with an empty `{}` and you get one question. While `state` is `step`, ask the AI the `text` **as a new question, apart from the chat**, and send its answer (the JSON text as it is) back with `batch`. Repeat until it is no longer `step`. One day takes about ten rounds.

- `done`: everything up to yesterday is tidied. Today's talk is tidied from tomorrow.
- `not_done`: something is left. `text` says why, and calling again later carries on from there.

The day changes at midnight on the computer that runs this program. If the AI's answer is not JSON, the same question comes again, and after three wrong answers it stops with `not_done`. The next call starts from that step. Even if tidying goes wrong, the original lines (`lines.jsonl`) do not change.

### Example

[examples/chat/chat.mjs](examples/chat/chat.mjs) is a small program that talks, remembers and tidies the days with your own Claude API key. Every message uses your Claude API credit.

```
node examples/chat/chat.mjs
```

First put your key in the environment variable `ANTHROPIC_API_KEY`. (PowerShell: `$env:ANTHROPIC_API_KEY="…"`) It uses Claude Opus 5.6. To use another model, put its name in `MODEL`. It has to be one that takes system messages in the middle of a chat, such as Claude Sonnet 5.6 or Claude Haiku 5.5.

## 7. What you may do with it

You may use SAKi Core for free, for yourself and to make indie games and programs. You may change it to fit your game. Before you distribute or sell a game or program with it inside, please do three things.

1. Write to support@projectsaki.com and get approval. The mail needs three things only: your name or your team's, the name of the game or program, and where it will be released.
2. Put this line in the credits or the description:

   ```
   Memory engine: SAKi Core - GitHub CaffeineCake
   ```
3. Include the [LICENSE](LICENSE) file, unchanged, in every copy you give out.

   Please add a link to github.com/CaffeineCake if you can. The line is required; the link is optional.

Companies, please ask first. The exact terms are in [LICENSE](LICENSE).

| | Allowed? |
|---|---|
| Personal use | Yes |
| Building it into an indie program or game and trying it out while you make it | Yes |
| Distributing or selling an indie program or game with it inside, changed or not | Yes, free, with approval by mail and the line above |
| Changing the settings and the personality documents | Yes |
| Reading the source, and changing it for yourself | Yes |
| Distributing a changed core on its own | No |
| Use by a company | Please ask first |

Changing the settings and the personality documents does not count as changing the program.

## 8. How the source is laid out

`core/` is the memory itself, and `server/` is the front door (`index.js` for the Claude app, `http.mjs` for other programs). To move to a new core, replace the `core/` folder only. Run the tests with `node --test test/*.test.mjs`, and make the install file with `node tools/pack.mjs`. (Only these need Node.js, 22 or newer.)

## 9. Questions and ideas

Please report bugs, requests and other feedback in the Issues of this repository, or by mail to support@projectsaki.com. Anyone can read the Issues. In either place, **please do not include your talks or memories.** A changed core may not be distributed on its own, so please describe fixes in words rather than sending code.

CaffeineCake

---

# 한국어

AI 대화용 장기 기억 코어 · 베타 0.1.0-beta.6

**나를 기억하는 친구와 나누는 일상적인 대화를 목적으로 만들었습니다.**

대부분의 AI 기억은 정보를 정확히 찾아 주는 데 초점을 둡니다. 본 코어는 사람을 알아보는 데 초점을 둡니다. 지난 대화를 불러오므로 매번 처음부터 설명하지 않아도 됩니다.

> 사용자: 나 내일 그날이야.
> AI: 면접? 지난주 내내 준비했잖아. 오늘은 일찍 자.
>
> (이해를 돕기 위한 예시입니다.)

이 베타는 두 가지 방식으로 쓸 수 있습니다.

- **클로드 데스크톱 앱에 설치하기**: 아래 1~5번.
- **자기 프로그램이나 게임에서 부르기 (API)**: [6번](#6-프로그램과-게임에서-부르기-api).

## 1. 설치

준비물은 클로드 데스크톱 앱 하나입니다. Node.js나 데이터베이스는 따로 설치하지 않습니다. Windows에서 시험하였으며, macOS에서는 아직 시험하지 않았습니다.

1. 이 저장소의 Releases에서 `saki-core-0.1.0-beta.6.mcpb` 파일을 받습니다.
2. 클로드 앱에서 Settings > Desktop app을 열고, Extensions 옆의 Manage > Advanced settings > Extension Developer > Install Extension…에서 받은 파일을 고릅니다.
3. 설치 화면은 영어로 나옵니다. Memory folder는 기억을 저장할 폴더이며, 비워 두어도 됩니다. 비워 두면 다음 폴더를 사용합니다.
   - Windows: `C:\Users\내이름\SAKiCore`
   - macOS: `/Users/내이름/SAKiCore`
4. 클로드 설정의 개인 지침에 다음 한 줄을 **꼭** 넣습니다. 넣지 않으면 기억을 열지 않을 수 있습니다.

   ```
   매번 답하기 전에 SAKi Core의 memory_turn을 한 번 불러 줘.
   ```

5. 새 대화를 열고 "나 새우 못 먹어, 기억해 줘"라고 말해 봅니다. 도구 사용을 허락할지 물으면 허락합니다. 말할 때마다 도구를 한 번, 하루 정리 때는 열 번쯤 부르므로, 앱의 SAKi Core 권한을 Always allow로 바꾸어 두면 편합니다.
6. 또 다른 새 대화에서 "나 못 먹는 거 뭐였지?"라고 물어 확인합니다.

**클로드에 원래 있는 메모리 기능은 끄는 것을 권합니다.** 두 기억이 함께 켜져 있으면 서로 다른 내용을 말하거나, 여기서 "잊어 줘"라고 한 일을 클로드의 메모리에서 꺼낼 수 있습니다. 클로드 설정의 메모리 항목에서 끌 수 있습니다.

### 제미나이로 쓰기 (안티그래비티)

제미나이는 PC에서 구글의 안티그래비티(Antigravity)로 이 기억을 쓸 수 있습니다. Node.js 20 이상이 필요합니다.

1. 이 저장소의 소스를 내려받아 압축을 풉니다.
2. 홈 폴더에 `.gemini/config/plugins/saki-core` 폴더를 만들고 다음 파일 두 개를 넣습니다. `PATH`는 압축을 푼 폴더로 바꾸고, Windows에서도 `/`로 적습니다.

   `plugin.json`

   ```json
   { "name": "saki-core" }
   ```

   `mcp_config.json`

   ```json
   {
     "mcpServers": {
       "saki-core": { "command": "node", "args": ["PATH/server/index.js"] }
     }
   }
   ```

3. 위 4번의 한 줄을 안티그래비티의 규칙(Rules)에도 넣습니다.
4. 안티그래비티를 껐다 켜고, 새 대화에서 "나 새우 못 먹어, 기억해 줘"라고 말해 봅니다. 도구 사용을 물으면 허락합니다.

클로드 앱에서도 쓰면 같은 기억 폴더를 엽니다. 클로드 앱에서 다른 폴더를 골랐으면 여기에도 `args` 뒤에 `"env": { "SAKI_CORE_FOLDER": "전체 경로" }`를 넣습니다.

### 개인 서버에 두고 쓰기 (SSH)

기억을 본인의 서버에 두고 PC 여러 대에서 함께 쓸 수 있습니다. PC가 SSH로 서버 안의 코어를 켜는 방식이므로, 포트를 새로 열거나 PC에 따로 설치할 것이 없습니다. SSH 키로 접속하는 리눅스 서버가 있어야 하고, 서버에 Git과 Node.js 20 이상이 필요합니다.

1. 서버의 홈 폴더에서 실행합니다.

   ```
   git clone https://github.com/CaffeineCake/saki-core.git
   ```

2. PC에서 다음을 실행하여, 아무것도 묻지 않고 버전 번호가 나오는지 확인합니다. `node`를 찾을 수 없다고 나오면, 서버에서 `which node`로 나온 전체 경로를 여기와 3번에 씁니다.

   ```
   ssh -T -o BatchMode=yes NAME@SERVER node --version
   ```

3. 클로드 앱에서 Settings > Developer > Edit Config를 열고 `claude_desktop_config.json`에 다음을 넣습니다. `NAME@SERVER`는 본인의 서버로, `Asia/Seoul`은 본인의 시간대로 바꿉니다. 코어는 이 시간대로 하루를 나눕니다.

   ```json
   {
     "mcpServers": {
       "saki-core": {
         "command": "ssh",
         "args": ["-T", "-o", "BatchMode=yes", "NAME@SERVER", "TZ=Asia/Seoul node saki-core/server/index.js"]
       }
     }
   }
   ```

   클로드 코드에서는 다음 한 줄로 됩니다.

   ```
   claude mcp add --scope user saki-core -- ssh -T -o BatchMode=yes NAME@SERVER "TZ=Asia/Seoul node saki-core/server/index.js"
   ```

4. 앱을 완전히 종료했다가 다시 열고, 위 설치의 4번부터 6번까지를 합니다.

- 다른 PC에도 똑같이 넣으면 모두 같은 기억을 씁니다. `.mcpb` 파일로 설치한 확장이 있으면 끕니다. 그 확장은 그 PC에 따로 기억을 저장합니다.
- 기억 폴더는 서버 홈 폴더의 `SAKiCore`입니다. 암호화하지 않으므로 서버를 관리하는 사람은 열어 볼 수 있습니다. 백업은 직접 해야 합니다.
- 새 버전은 서버에서 `git -C saki-core pull`을 실행하고 앱을 다시 켜면 됩니다.
- **휴대전화와 웹의 클로드에서는 이 방법이 불가능합니다.** 인터넷에 열려 있고 로그인이 있는 서버가 필요한데, 이 저장소에는 없습니다. 필요하면 쓰시는 AI에게 만들어 달라고 해 보십시오. 로그인 없이는 절대 열지 말아 주십시오. 주소를 알아낸 사람이 기억을 모두 읽을 수 있습니다. `server/http.mjs`도 그대로 열면 안 됩니다. 같은 컴퓨터 안에서만 쓰도록 만든 파일입니다.

## 2. 사용

| 하고 싶은 일 | 방법 |
|---|---|
| 기억해 두기 | 평소 대화는 자동으로 저장되어 기억됩니다. 특별히 기억시키고 싶은 내용은 "기억해 줘"라고 말합니다. |
| 꺼내지 않게 하기 | "○○ 얘기는 잊어 줘", "그 얘긴 꺼내지 마"처럼 편하게 말합니다. 다른 언어로 말해도 됩니다. |
| 다시 꺼내게 하기 | "○○ 얘기 다시 기억해 줘"라고 말합니다. "다시 기억해 줘"라고만 하면 마지막에 잊어 달라고 한 것 하나만 돌아옵니다. |
| 지난 일 찾기 | 그냥 물어봅니다. |
| 하루 정리 | 새 대화를 열고 "기억 정리해 줘"라고 말합니다. |
| 이름 정하기, 바꾸기 | "내 이름은 ○○야", "네 이름은 이제 ○○야"라고 말합니다. 첫 대화에서 먼저 물어보기도 합니다. |
| 성격 정하기 | 기억 폴더의 `persona.md`에 말투와 성격을 적습니다. 새 대화부터 적용됩니다. |

### "잊어 줘"

- 무엇을 꺼내지 않을지는 대화하는 AI가 알아듣고, 그 일을 가리키는 낱말로 앞의 말을 찾아 숨깁니다.
- 몇 마디를 숨겼는지 AI가 알려 줍니다. 너무 많으면 "엄마 얘기는 다시 기억해 줘"처럼 말하면 됩니다.
- AI가 드물게 잘못 알아들을 수 있습니다. 가벼운 모델일수록 그렇습니다.
- 같은 낱말이 든 다른 말도 함께 숨을 수 있습니다. "약 얘기는 잊어 줘"에 "약 세 시간"이 숨는 경우입니다.
- 하루 정리까지 마친 뒤에 되살린 말은 찾기로만 나옵니다. 오래 간직한 기억으로는 저절로 돌아오지 않습니다.
- 파일에서 지우는 기능은 아닙니다. 완전 삭제는 준비 중입니다.

### 성격 정하기 (`persona.md`)

이 파일은 첫 대화를 하고 나면 생깁니다. 메모장(Windows)이나 텍스트 편집기(macOS)로 열어, 안내 글이 끝나는 `-->` 표시 **아래에** 적어 주십시오. `<!--`와 `-->` 사이에 적은 글은 읽지 않습니다.

### 하루 정리

- 지난 대화를 돌아보고 오래 간직할 기억을 고르는 일입니다. 어제까지의 대화만 정리합니다.
- 하루에 한 번이 적당합니다. 며칠 거르면 다음에 이어서 정리합니다.
- 별도의 이용료는 없으나 클로드 사용량이 듭니다.
- 정리하지 않아도 적기와 찾기는 됩니다. 다만 "기억해 줘"라고 한 말이 많이 쌓이면, 오래된 부탁은 물어보아야 나옵니다.

## 3. 기억은 어디에 있고 어디로 가는가

- 기억은 사용자 PC의 기억 폴더에 일반 파일로 저장합니다. 암호화하지 않으므로, 그 PC를 쓰는 사람은 열어 볼 수 있습니다.
- 본 프로그램은 인터넷에 직접 연결하지 않습니다. 다만 **클로드가 기억을 읽거나 찾거나 정리하면 그 내용은 대화의 일부로 클로드(Anthropic)에 전달됩니다.**
- 비밀번호, 카드 번호, 전화번호, 주민등록번호 등은 적기 전에 가리지만, 모든 형태를 잡아내지는 못합니다. 전화번호는 한국 번호를 중심으로 가리므로 다른 나라 번호는 그대로 저장될 수 있습니다. 줄표 없이 이어 쓴 주민등록번호와 계좌번호는 운송장 번호와 구별되지 않아 가리지 않습니다. 비밀번호는 말하지 말아 주십시오.

| 파일 | 내용 |
|---|---|
| `lines.jsonl` | 적힌 말의 원본. 가장 중요한 파일입니다. 긴 말은 4,000자씩 세 줄(12,000자)까지 나누어 적고, 하루에 2,000줄까지 적으며, 넘으면 알려 줍니다. "잊어 줘" 바로 뒤의 AI 대답과, 그 뒤 24시간 안에 잊은 말이 들어간 AI 대답은 적지 않습니다. |
| `persona.md` | AI의 성격과 말투. 고쳐도 됩니다. |
| `people.json` | 사용자와 AI의 지금 이름, 그리고 옛 이름과 별명. 이 베타에서는 사용자 한 사람만 다룹니다. |
| `meta.json`, `core/` | 찾기와 정리에 쓰는 파일. |
| `*.unreadable-날짜` | 읽을 수 없게 된 파일을 지우지 않고 옆으로 옮겨 둔 것입니다. 문제가 없으면 지워도 됩니다. |
| `nature.md` (선택) | 절대 바뀌지 않아야 할 본성을 적으면, 정리할 때 고른 기억을 다음 대화에서 한 번 더 확인합니다. 없어도 됩니다. |

기억 폴더를 OneDrive, iCloud, Dropbox 같은 동기화 폴더에 두지 말아 주십시오. 동시에 쓰이면서 파일이 갈라질 수 있습니다.

### 밖으로 보내지 않는지 확인하는 방법

직접 확인하실 수 있습니다.

- **쓰시는 클로드에게 물어보기**: 이 저장소의 `core`와 `server` 폴더를 주고 "이 프로그램이 인터넷으로 무엇을 보내는지 봐 줘"라고 묻습니다.
- **직접 찾아보기**: 두 폴더에서 인터넷에 쓰는 Node.js 기능(`node:http`, `node:https`, `node:net`, `fetch`)을 찾아봅니다. `server/http.mjs`의 `node:http` 하나만 나옵니다. 프로그램과 게임에서 쓰는 파일이고 설치 파일에는 들어 있지 않습니다. 같은 컴퓨터에서 오는 요청을 받기만 하며, 밖으로 요청을 보내지 않습니다.

설치 파일은 이 파일들을 그대로 묶은 zip입니다. 이름 끝을 `.zip`으로 바꾸면 안을 볼 수 있습니다.

### 백업과 복원

1. 클로드 앱을 완전히 종료합니다.
2. 기억 폴더를 통째로 다른 곳에 복사합니다.
3. 되돌릴 때는 앱을 종료한 상태에서 그 폴더를 원래 자리에 놓습니다.

### 완전히 지우기

1. 클로드 앱의 Extensions에서 SAKi Core를 제거합니다. 기억 폴더는 그대로 남습니다.
2. 앱을 종료하고 기억 폴더(기본값은 홈 폴더의 `SAKiCore`)를 삭제한 뒤 휴지통을 비웁니다. 따로 만든 백업도 삭제합니다.
3. 클로드에 이미 전달된 내용은 클로드의 대화 기록에 있으므로, 클로드에서 그 대화를 삭제합니다.

## 4. 새 버전

- 이 방식으로 설치한 확장은 **저절로 업데이트되지 않습니다.** 새 `.mcpb` 파일을 받아 다시 설치해 주십시오. ([클로드 공식 안내](https://support.claude.com/en/articles/10949351))
- 기억 폴더는 프로그램 밖에 있으므로 새 버전을 설치해도 그대로입니다. 그래도 먼저 백업하는 것을 권합니다.
- 기억 파일에는 모양 번호가 있습니다. 새 버전은 옛 파일을 읽어 바꾸고, 바꾸기 전 파일을 옆에 남깁니다. 옛 버전은 더 새로운 파일을 만나면 고치지 않고 멈춘 뒤 알려 줍니다.

## 5. 아직 안 되는 것

- **대화의 마지막 대답은 기억하지 못할 수 있습니다.** 클로드 앱에서 AI의 대답은 다음 말을 보낼 때 함께 저장됩니다. 사용자가 한 말은 바로 저장됩니다.
- **찾기는 날짜가 아니라 낱말로 합니다.** 줄마다 날짜가 적혀 있어 그날의 말이 이미 AI 앞에 있으면 "그저께 뭐 했지?"에도 답합니다. 더 오래된 날은 "5월에 간 여행"처럼 그날의 낱말을 함께 말해야 찾을 수 있습니다.
- **한국어에 맞추어 만들었습니다.** 다른 언어로도 적기, 읽기, 낱말로 찾기는 되지만, 정리할 때 약속을 짧게 줄이는 기준은 한국어 길이에 맞추어져 있습니다.
- 말이 수만 줄 쌓였을 때 기억 폴더 안의 `core` 폴더가 없으면, 첫 찾기가 1분 가까이 걸릴 수 있습니다. 그다음부터는 빠릅니다.
- 한 사람이 쓰는 것을 전제로 합니다. 기억은 설치한 PC에만 있으며, 여러 PC에서 함께 쓰려면 개인 서버에 두어야 합니다. 휴대전화에서는 불가능합니다.

| 구분 | 상태 |
|---|---|
| 로컬 설치 (클로드 데스크톱 앱) | 베타 |
| 개인 서버 (PC에서 SSH로) | 베타 |
| 챗지피티 연결 | 준비 중 |
| 개인 개발 프로그램, 게임 연동 (API) | 베타 (같은 컴퓨터 안에서) |
| 공식 서버 이용 | 베타 |

## 6. 프로그램과 게임에서 부르기 (API)

> **방은 반드시 만드는 사람의 서버가 정합니다.** 방 하나는 사람 하나와 캐릭터 하나의 기억입니다. 열쇠를 가진 쪽은 모든 방을 읽을 수 있으므로, 온라인 게임에서는 열쇠를 게임 서버에만 두고, 방 이름은 로그인한 사람을 보고 서버가 정하십시오. 플레이어가 보낸 이름을 그대로 쓰면 남의 기억이 열립니다.

클로드 앱이 쓰는 것과 같은 기억을 다섯 가지 일로 나누어 HTTP로 부릅니다. Node.js 20 이상만 있으면 되고, 따로 설치할 것은 없습니다. AI는 만드는 사람이 자기 키로 직접 부르며, 본 프로그램은 AI 키를 받지 않습니다.

### 켜기

```
node server/http.mjs
```

준비되면 한 줄이 나옵니다.

```json
{"url":"http://127.0.0.1:4627","key_file":"C:\\Users\\내이름\\SAKiCoreAPI\\key.txt"}
```

- 같은 컴퓨터 안에서만 열립니다. 웹페이지에서 부르는 것(`Origin`이 붙은 요청)은 거절합니다.
- 열쇠는 처음 한 번 만들어 `key.txt`에 두고 계속 씁니다. 부를 때마다 `Authorization: Bearer 열쇠`를 붙입니다.
- 기억은 `SAKiCoreAPI/rooms/방이름`에 저장합니다. 클로드 앱의 기억 폴더와는 따로입니다. 같은 기억을 쓰려면 클로드 앱 설정의 Memory folder에 그 방의 폴더를 적습니다.
- 캐릭터의 성격과 말투는 방 폴더의 `persona.md`에 적습니다. 방을 처음 부르면 생깁니다.
- 따로 정하지 않으면 사용자 홈 폴더의 `SAKiCoreAPI`에 둡니다. (Windows는 `C:\Users\내이름\SAKiCoreAPI`)
- 끄려면 켠 창에서 Ctrl+C를 누르거나 그 프로세스를 끝냅니다. 갑자기 꺼져도 이미 적은 말은 남습니다.
- **없는 방 이름을 부르면 새 방이 생깁니다.** 이름을 잘못 적어도 오류가 나지 않고 빈 기억이 나옵니다.
- 한 사람의 기억을 지우려면 프로그램을 끄고 `rooms/방이름` 폴더를 지웁니다. 되돌릴 수 없습니다.

| 환경 변수 | 뜻 |
|---|---|
| `SAKI_CORE_API_PORT` | 포트. 기본 4627. `0`이면 빈 포트를 알아서 고르며, 나온 `url`을 읽어 쓰면 됩니다. |
| `SAKI_CORE_API_FOLDER` | 기억을 둘 폴더 (전체 경로) |
| `SAKI_CORE_API_KEY` | 열쇠를 직접 정할 때 (영문, 숫자, 기호로 16~200자, 띄어쓰기 없이). 이때는 `key.txt`를 만들지 않습니다. |

### 부르기

모두 `POST`이고, 보내는 것과 받는 것은 UTF-8 JSON입니다. 방 이름은 영어 소문자, 숫자, `-`, `_`로 64자까지입니다.

| 주소 | 보내는 것 | 받는 것 |
|---|---|---|
| `/v1/{방}/read` | 없음 | `text` 기억 글, `seen` |
| `/v1/{방}/log` | `user` 이번 사람 말, `reply` 이번 대답, `seen` | `lines` 적은 줄 번호, `cut`, `seen`, `text` |
| `/v1/{방}/search` | `question` 물음, `words` 낱말들 | `text` 찾은 글 |
| `/v1/{방}/remember` | `text` 부탁한 말 그대로, 그리고 필요하면 `forget` 잊을 낱말들, `remember_again` 다시 기억할 낱말들, `their_name` 사람 이름, `your_name` 캐릭터 이름 | `text` 된 일 |
| `/v1/{방}/tidy` | 처음에는 없음, 다음부터 `batch`와 `answer` | `state`, `batch`, `text` |
| `GET /v1/health` | 없음 (열쇠도 없이) | `{"ok":true}` |

`cut`은 너무 길어서 뒤가 잘린 쪽입니다. 사람 말이면 `"user"`, 대답이면 `"reply"`가 들어 있고, 다 적었으면 `[]`입니다. 한 번에 12,000자까지 적습니다.

시험해 보려면 이것을 `try.mjs`로 저장하고, 프로그램을 켜 둔 채 `node try.mjs`를 실행합니다. `me`가 방 이름입니다.

```js
const url = 'http://127.0.0.1:4627', key = 'key.txt 안의 열쇠';
const call = async (what, body = {}) => (await fetch(`${url}/v1/me/${what}`, {
  method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(body),
})).json();
console.log(await call('log', { user: '나 새우 못 먹어', reply: '알았어.' }));
console.log(await call('search', { question: '나 뭐 못 먹지?', words: ['새우'] }));
```

답은 늘 `{"ok":true,"text":"…","notes":[]}` 모양이고, 위의 것이 더 붙습니다. `text`는 AI에게 그대로 줄 글(영어 안내와 기억)이고, `notes`는 파일이 깨졌을 때처럼 사람에게 알릴 말입니다. 안 되면 `{"ok":false,"error":"…","text":"까닭"}`이 옵니다.

| 상태 | `error` | 뜻 |
|---|---|---|
| 400 | `bad_request`, `room` | 보낸 모양이나 방 이름이 잘못됨 |
| 401, 403 | `key`, `forbidden` | 열쇠가 다름, 웹페이지에서 부름 |
| 404, 405, 413 | `not_found`, `method`, `too_big` | 없는 주소, POST가 아님, 1MB를 넘음 |
| 422 | `refused` | 적을 말이 비었거나 너무 긺 (`remember`는 500자까지) |
| 429 | `daily_limit` | 하루 한도가 차서 적지 않음 |
| 500, 503 | `memory`, `busy` | 기억 폴더를 못 씀, 다른 프로그램이 쓰는 중 |

하루 한도는 방마다 지난 24시간에 사람 말 2,000줄, `remember` 100번입니다.

### 대화 한 번의 순서

1. 대화를 열 때 `read`를 한 번 부르고, 받은 `text`를 AI의 시스템 프롬프트에 넣습니다.
2. AI에게 `search`와 `remember`를 도구로 줍니다. 받은 도구 입력을 그대로 보내고, 돌아온 `text`를 도구 결과로 줍니다. **"잊어 줘"는 AI가 `remember`에 `forget`을 채워 부를 때만 됩니다.** 도구 이름은 안내 글에 나오는 `memory_search`, `memory_remember`로 두는 것이 좋습니다. 도구의 모양은 [예제](examples/chat/chat.mjs)의 `TOOLS`를 그대로 쓰면 됩니다.
3. 대답이 끝날 때마다 `log`에 **이번 사람 말과 이번 대답**을 보냅니다. (직전 대답이 아닙니다.) `remember`는 `log`보다 먼저 끝나 있어야 합니다. 응답을 못 받아 같은 것을 10분 안에 다시 보내도 두 번 적히지 않습니다. 다만 10자 이하의 짧은 말은 두 번 적힐 수 있습니다. ("ㅋㅋ"처럼 정말 두 번 하는 말이 있어서입니다.)
4. `log`의 `text`가 비어 있지 않으면 다음 차례에 AI에게 함께 줍니다. 같은 방의 다른 대화에서 온 말이나 알릴 일입니다. `seen`은 다음 `log`에 그대로 돌려줍니다.

"잊어 줘"에 대한 대답은 적지 않습니다. 그래서 그때는 `lines`가 사람 말 하나뿐입니다.

### 하루 정리

`tidy`를 빈 `{}`로 부르면 문제가 하나 옵니다. `state`가 `step`이면 `text`를 **대화와 상관없는 새 질문으로** AI에게 묻고, 답(JSON 글자 그대로)을 `batch`와 함께 다시 보냅니다. `step`이 아닐 때까지 되풀이합니다. 하루치에 열 번쯤 걸립니다.

- `done`: 어제까지 다 정리했습니다. 오늘 이야기는 내일부터 정리합니다.
- `not_done`: 남은 것이 있습니다. 까닭은 `text`에 있으며, 다음에 다시 부르면 이어서 합니다.

날은 이 프로그램을 켠 컴퓨터의 자정에 바뀝니다. AI의 답이 JSON이 아니면 같은 문제가 다시 오고, 세 번 틀리면 `not_done`으로 멈춥니다. 다음에 부르면 그 단계부터 합니다. 정리가 잘못되어도 적힌 말의 원본(`lines.jsonl`)은 바뀌지 않습니다.

### 예제

[examples/chat/chat.mjs](examples/chat/chat.mjs)는 자기 클로드 API 키로 얘기하고, 기억하고, 하루 정리까지 하는 작은 프로그램입니다. 메시지마다 AI 요금이 듭니다.

```
node examples/chat/chat.mjs
```

먼저 환경 변수 `ANTHROPIC_API_KEY`에 자기 키를 넣습니다. (PowerShell: `$env:ANTHROPIC_API_KEY="…"`) 모델은 Claude Opus 5.6이며, 다른 모델을 쓰려면 `MODEL`에 그 이름을 넣습니다. 대화 중간의 system 글을 받는 모델이어야 합니다. (Claude Sonnet 5.6, Claude Haiku 5.5 등)

## 7. 사용 범위

본 코어는 사용 공개 프로그램입니다. 인디 게임과 프로그램 개발에 무료로 이용할 수 있으며, 게임에 맞게 고쳐서 넣어도 됩니다. 본 코어를 넣은 게임이나 프로그램을 배포하거나 판매하기 전에 다음 세 가지를 지켜 주십시오.

1. support@projectsaki.com 으로 메일을 보내 승인을 받습니다. 메일에는 만든 이나 팀의 이름, 게임이나 프로그램의 이름, 어디에 내는지 세 가지만 적어 주시면 됩니다.
2. 크레딧이나 소개 글에 다음 한 줄을 넣습니다.

   ```
   Memory engine: SAKi Core - GitHub CaffeineCake
   ```
3. 나누어 주는 모든 사본에 [LICENSE](LICENSE) 파일을 고치지 않고 함께 넣습니다.

   가능하면 github.com/CaffeineCake 링크도 넣어 주십시오. 링크는 부탁이며 조건이 아닙니다.

기업은 먼저 문의해 주십시오. 정확한 조건은 [LICENSE](LICENSE)를 따릅니다.

| 항목 | 허용 여부 |
|---|---|
| 개인 사용 | 가능 |
| 인디 개발물에 넣어 만들고 시험하기 | 가능 |
| 본 코어를 넣은 인디 개발물의 배포 및 판매 (고쳐서 넣은 것도 포함) | 가능 (무료, 메일 승인과 위의 한 줄) |
| 설정값 및 성격 문서 변경 | 가능 |
| 소스 코드 열람 및 개인적 수정 | 가능 |
| 고친 코어만 따로 배포 | 불가능 |
| 기업 사용 | 별도 문의 |

설정값 및 성격 문서의 변경은 수정으로 보지 않습니다.

## 8. 소스 구성

`core/`는 기억을 다루는 코어, `server/`는 앞문입니다. (`index.js`는 클로드 앱, `http.mjs`는 다른 프로그램) 새 코어는 `core/` 폴더만 바꾸어 넣으면 됩니다. 시험은 `node --test test/*.test.mjs`, 설치 파일 만들기는 `node tools/pack.mjs`입니다. (이때만 Node.js 22 이상이 필요합니다.)

## 9. 문의와 의견

고장, 바라는 점, 고칠 점은 이 저장소의 Issues나 메일(support@projectsaki.com)로 알려 주십시오. Issues는 누구나 볼 수 있는 자리입니다. 어느 쪽에든 **대화나 기억 내용은 적지 말아 주십시오.** 고친 코어만 따로 배포하는 것은 허용하지 않으므로, 고칠 점도 코드 대신 글로 받습니다.

CaffeineCake
