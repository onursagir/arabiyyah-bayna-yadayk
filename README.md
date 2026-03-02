# Arabiyyah Bayna Yadayk - Arabic Vocabulary Extractor for Anki (AI-Powered) 🇸🇦

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Built with Bun](https://img.shields.io/badge/Bun-%23000000.svg?style=flat&logo=bun&logoColor=white)](https://bun.sh)
[![Powered by Gemini](https://img.shields.io/badge/Google%20GenAI-Gemini-blue.svg)](https://ai.google.dev/)

Arabiyah is a fast, automated command-line tool built to seamlessly extract, translate, and sync Arabic vocabulary from the world-renowned **Al-Arabiyyah Bayna Yadayk (العربية بين يديك)** curriculum directly into **Anki** flashcards.

If you are learning Arabic and want to build a highly effective spaced repetition system (SRS) deck based on the Al-Arabiyyah Bayna Yadayk course, this tool automates the heavy lifting by leveraging Google GenAI (Gemini) for highly accurate, context-aware translations.

## 🚀 Key Features

- **Arabiyyah Bayna Yadayk (العربية بين يديك) Dataset**: Specially tailored to process, extract, and organise vocabulary datasets from the Al-Arabiyyah Bayna Yadayk textbooks.
- **AI-Powered Arabic Translation**: Utilizes Google GenAI to accurately translate extracted Arabic words into English (or any target language), providing nuanced and context-appropriate meanings.
- **Direct AnkiConnect Integration**: Instantly syncs your newly translated Arabic vocabulary directly into your Anki Desktop app as flashcards, ready for your daily review.
- **Instant TSV Exports**: Alternatively, save vocabulary to TSV (Tab-Separated Values) files for manual import into Anki, Quizlet, Memrise, or any other flashcard app.
- **Fast Execution**: Built with Bun and TypeScript for incredibly fast extraction and processing.

## 🛠 Prerequisites

To use this Arabic to Anki extractor, you will need:
- [Bun](https://bun.sh/) installed on your machine.
- An API Key for **Google GenAI / Gemini** (Grab yours [here](https://aistudio.google.com/)).
- [AnkiConnect](https://foosoft.net/projects/anki-connect/) installed as an add-on in your Anki Desktop app (if you want direct Anki syncing).

## 📥 Installation

1. Clone this repository:
   ```bash
   git clone https://github.com/yourusername/arabiyah.git
   cd arabiyah
   ```
2. Install the necessary dependencies via Bun:
   ```bash
   bun install
   ```
3. Set up your environment variables (e.g., `GEMINI_API_KEY`) to access Google's GenAI features.

## 💻 Usage

The easiest way to use the CLI is to run the interactive setup:

```bash
bun start
```

Alternatively, you can run specific tasks individually depending on your workflow:

- **Extract Arabic vocabulary from source files:**
  ```bash
  bun run extract
  ```
- **Translate extracted Arabic into your target language using AI:**
  ```bash
  bun run translate
  ```
- **Export translated words to an Anki-compatible spreadsheet (TSV):**
  ```bash
  bun run export
  ```

## 🧠 Why Arabiyyah Bayna Yadayk?

**Al-Arabiyyah Bayna Yadayk (العربية بين يديك)** is one of the most popular and comprehensive Arabic language curriculums used worldwide. Creating flashcards manually for every chapter is incredibly time-consuming. This open-source tool automates the entire process, bridging the gap between rigorous textbook study and modern spaced repetition software (SRS) like Anki. 

Perfect for students of the Arabic language, Islamic studies, and self-learners.

## 👨‍💻 Development

- **Formatting the codebase:** `bun run format`
- **Linting:** `bun run lint`

## 📄 License

This project is licensed under the MIT License.

---

*Keywords: Arabic Language Learning, Al-Arabiyyah Bayna Yadayk, العربية بين يديك, Anki Arabic Deck, Arabic Flashcards, Spaced Repetition System, SRS, AI Translation, Google Gemini API, Vocabulary Extractor, Learn Arabic, Arabic to English Translation, Automate Anki Cards, Bun CLI Tool, TypeScript.*
