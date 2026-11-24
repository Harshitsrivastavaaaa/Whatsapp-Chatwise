# AI Models

This folder holds the local AI models WhatsApp Chatwise uses for replies. The app starts Ollama with this folder, so any model downloaded here shows up in **AI Assistant → Local Model**.

## Download a model

Double-click **`download-models.bat`** in this folder and pick from the list. Or, from the project folder:

```powershell
npm run models
npm run models -- qwen2.5:3b
```

You need [Ollama](https://ollama.com) installed. A download that is stopped picks up where it left off next time.

## Recommended models

| Model | Size | Notes |
|---|---|---|
| `gemma2:2b` | 1.6 GB | Default. Good all-rounder |
| `qwen2.5:3b` | 1.9 GB | Larger, try it if replies are weak |
| `qwen2.5:1.5b` | 1.0 GB | Small, for PCs short on memory |
| `gemma3:1b` | 0.8 GB | Smallest and quickest |
| `llama3.2:3b` | 2.0 GB | Alternative to try |
| `phi3:mini` | 2.2 GB | Weak at Hinglish in testing |

Any model from [ollama.com/library](https://ollama.com/library) works. With 8 GB of RAM, stay under about 3 GB.

## Good to know

- Don't edit or rename the files Ollama creates here (`blobs`, `manifests` and the rest).
- Models are too large for GitHub, so git ignores everything here except this guide and the download script.
- To delete a model, start Ollama with this folder and run `ollama rm <name>`, or delete the whole folder to remove them all.
- To use a different folder instead, set `STUDIO_MODELS_DIR` in `.env`.
