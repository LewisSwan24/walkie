# Walkie for VS Code

Hands code to the Claude Code that [Walkie](../../README.md) runs on this PC, and shows in the status bar what it is doing.

- **Ask Claude About This**: select some code, say what you want, and it goes to the project's conversation with the file and the lines. The
  answer comes back as a message, and can be opened beside your code.
- **Have Claude Fix the Problems in This File**: sends the errors and warnings that VS Code shows for it.
  The light bulb beside a problem sends that one.
- **Make a Checkpoint** saves your files and keeps how all of the project is now. Go back to it from the watch or the page.
- **Turn the Watch to This Project**, and **Open the Page**.
- The status bar says when a request waits on your wrist and which project has a new answer. Point at it to see every project and what you missed. A request can only be answered on the wrist: this extension has no way to do it.

Walkie has to be running, and the folder has to be one of its projects (`walkie projects add <folder>`).

## Installing it

It is not in the marketplace. There is nothing to build; pack it and install the file:

```bash
cd editors/vscode
npx @vscode/vsce package
code --install-extension walkie-0.1.0.vsix
```

It reads the port and the token of the running walkie from `run.json` in walkie's own folder, speaks to `127.0.0.1` only, and has no
dependencies.
