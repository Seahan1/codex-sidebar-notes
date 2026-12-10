# Codex Sidebar Notes

A lightweight notes panel for Codex Desktop. Jot down an idea or paste an excerpt, then get back to the conversation. Notes are saved per conversation, and you can edit, preview, or export them from the sidebar.

## Install

You need **Node.js 24 or later**, Codex Desktop, and the `codex` command in your terminal. If you need the CLI, install it with `npm install -g @openai/codex`. [Codex CLI documentation](https://developers.openai.com/codex/cli/)

1. Extract the prebuilt ZIP, or [build from source](#build-from-source). Open PowerShell in the folder containing `.agents` and `dist`.
2. Register the local marketplace and install the plugin.

   ```powershell
   codex plugin marketplace add (Get-Location).Path
   codex plugin add codex-highlights@highlights-local
   ```

3. Restart Codex. Open a local conversation and select the notes panel from the right-hand panel menu. The plugin interface is in Simplified Chinese.

## Take notes and export

1. Write a note or paste part of a reply into the sidebar. Switch between Markdown source and formatted preview as you edit, then save the note.
2. Select the export button in the saved notes section. On your first export, enter the full path to a local folder, then save the folder and export. The plugin creates the folder if needed.
3. Use the export folder button to change where future exports go.

Each conversation exports to one `.md` file in the selected folder. Exporting again replaces the file with the latest saved notes and overwrites any edits made directly in that file.

## Update

1. Extract the new ZIP into the folder you registered as the local marketplace and replace the existing package files.
2. Run `codex plugin add codex-highlights@highlights-local` again, then restart Codex.

Notes and the export folder setting are stored in a local SQLite database and carry over when you update.

## Build from source

Run these commands from the repository root in PowerShell to build and package the plugin.

```powershell
npm ci
npm run build
$version = (Get-Content -Raw plugin/plugin.json | ConvertFrom-Json).version
tar.exe -a -cf "dist/codex-highlights-$version.zip" README.md LICENSE .agents/plugins/marketplace.json dist/plugin
```

## License

Licensed under the [MIT License](LICENSE).
