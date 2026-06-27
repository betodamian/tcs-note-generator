# TCS Note Generator

A Chrome extension that turns brief tutor notes into polished, parent-facing session summaries and matching homework assignments using Google's Gemini models. Built for coding tutors who write end-of-session notes for every student, it saved roughly 10 minutes per session across a team of 20+ tutors.

## What it does

The extension injects a small popup into the note-writing page. A tutor types a few quick notes about what a student worked on, picks a Gemini model, and clicks Generate. The extension then:

1. Reads context already on the page (student name, current project, programming language) to ground the output.
2. Sends that context plus the tutor's notes to a Gemini model through the Vertex AI API.
3. Writes a clean, encouraging parent summary into the note field.
4. Generates a short, level-appropriate homework assignment and drops it into the homework field.

Two separate prompt templates keep the summary and the homework focused and consistent across the whole team.

## Features

- One-click generation of both the parent summary and the homework assignment.
- Model picker supporting several Gemini versions.
- Override field for manually setting the project name and language when the page values are wrong or missing.
- Auto-fills page context (student name, project, language) so notes stay specific.
- Minimize button and a Ctrl+Shift+U hotkey to restore the popup.
- Press Enter to submit, Shift+Enter for a new line.

## How it works

The extension is a Manifest V3 content script that runs only on the note-writing page. Authentication uses a Google Cloud service account: the extension builds and signs a JWT in the browser with the Web Crypto API, exchanges it for a short-lived OAuth access token, and calls the Vertex AI endpoint with that token.

| File | Purpose |
| --- | --- |
| `manifest.json` | Extension manifest (Manifest V3). |
| `content.js` | Injects the UI, reads page context, signs the JWT, calls Vertex AI, and inserts the results. |
| `window.html` | Markup for the popup. |
| `style.css` | Popup styling. |
| `instructions_summary.txt` | Prompt template for the parent summary. |
| `instructions_homework.txt` | Prompt template for the homework assignment. |
| `service-account.example.json` | Template for the Google Cloud credentials (copy and fill in your own). |

## Setup

This extension talks to Vertex AI on your own Google Cloud project. You need to supply your own credentials.

1. Create a Google Cloud project and enable the Vertex AI API.
2. Create a service account with access to Vertex AI and download its JSON key.
3. Copy the template and add your key:
   ```bash
   cp service-account.example.json service-account.json
   ```
   Paste the values from your downloaded key into `service-account.json`. This file is gitignored and never committed.
4. Load the extension in Chrome:
   - Go to `chrome://extensions`.
   - Enable Developer mode.
   - Click "Load unpacked" and select this folder.

The content script is scoped to a specific internal note page in `manifest.json`. Update the `matches` pattern there if you want to run it elsewhere.

## Security notes

- `service-account.json` holds a private key and is listed in `.gitignore`. Never commit it.
- A service account key bundled inside a browser extension is readable by anyone who has the unpacked extension. Treat the credential as shared-secret only within a trusted team, scope the service account to the minimum permissions it needs, and rotate the key if it is ever exposed.

## Tech

JavaScript, Chrome Extensions (Manifest V3), Web Crypto API, Google Vertex AI (Gemini models).
