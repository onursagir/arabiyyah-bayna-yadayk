# Arabiyah

A command-line tool built with Bun and TypeScript to extract, translate, and sync Arabic vocabulary directly to Anki, specifically tailored for the **Arabiyyah Bayna Yadayk (العربية بين يديك)** dataset.

## Features

- **Extract**: Extracts vocabulary from texts.
- **Translate**: Translates Arabic vocabulary into your desired language using Google GenAI.
- **Export/Sync to Anki**: Exports the translated vocabulary to a TSV format or syncs it directly using AnkiConnect.

## Prerequisites

- [Bun](https://bun.sh/)
- API Key for Google GenAI (e.g., Gemini)
- [AnkiConnect](https://foosoft.net/projects/anki-connect/) (if syncing directly to Anki Desktop)

## Installation

1. Clone this repository.
2. Install dependencies:
   ```bash
   bun install
   ```
3. Set up your environment variables (e.g., Google Gemini API Key). 

## Usage

You can use the CLI to interactively run the various commands:

```bash
bun start
```

Alternatively, you can run specific tasks directly:

- **Extract vocabulary:**
  ```bash
  bun run extract
  ```
- **Translate vocabulary:**
  ```bash
  bun run translate
  ```
- **Export to Anki (TSV):**
  ```bash
  bun run export
  ```

## Development

- Formatting: `bun run format`
- Linting: `bun run lint`

## License

MIT
