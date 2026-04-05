# FirmwareForge

**FirmwareForge** is an AI-native Arduino IDE designed to supercharge your embedded systems development workflow. Powered by Gemini 2.5 Flash (with Groq fallbacks), it integrates advanced AI assistance with a rich code editor and a standalone circuit simulator, all within a sleek desktop application.

## Project Brief

FirmwareForge bridges the gap between AI-assisted brainstorming and traditional firmware building by offering an all-in-one desktop environment. Features include:
- **AI-Powered Workflows**: A built-in "Agent" panel supporting multiple modes:
  - *Planning Mode*: Discuss your project goals and get a step-by-step roadmap formatted as an interactive checklist.
  - *Chat Mode*: Converse with the AI mentor for guidance without direct code changes. Includes voice capabilities (ElevenLabs TTS & STT) to speak to the AI and have it reply audibly.
  - *Fast Build Mode*: Get immediate code generation inserted directly into the editor for quick prototyping.
- **Circuit Simulation View**: A local offline SVG rendering pipeline that visualizes AI-generated circuit connections dynamically based on your code (using `@wokwi/elements`). 
- **Native Arduino Integration**: Leverages `arduino-cli` to search/install boards and libraries, compile sketches, upload to supported boards, and view output right in the IDE through a built-in serial monitor.
- **Resilient AI Strategy**: Automatically falls back to Groq APIs if the primary Gemini API is subjected to rate limits.

## Architecture Overview

FirmwareForge is built on the **Electron** framework using **React**, **TypeScript**, and **Webpack**.

```text
src/ <- Core application root
  main.ts <- Electron Main Process
  preload.ts <- IPC security bridge
  renderer/ <- React Frontend
    App.tsx <- Main layout & global state
    components/ <- Reusable UI modules
      AgentPanel.tsx <- AI workflow container
      SimulationView.tsx <- Offline SVG circuit renderer
      Editor.tsx <- Code editor (Monaco)
      Toolbar.tsx <- Top action bar
      BottomPanel.tsx <- Serial monitor & logs
```

## Environment Variable Requirements

FirmwareForge uses external APIs for its AI and voice services. You must provide the following keys in a `.env` file at the root of the project:

```env
# Required: Your Google Gemini API Key for primary code generation & planning
GEMINI_API_KEY=your_gemini_key_here

# Required: Your Groq API Key used as a fallback if Gemini rate-limits
GROQ_API=your_groq_key_here
```

## Local Setup Guide

Follow these steps to run FirmwareForge on your local development machine:

### Prerequisites
1. **Node.js**: Version 18 or higher is recommended.
2. **arduino-cli**: You must have `arduino-cli` installed and accessible globally in your system's `PATH`.

### Installation
1. Clone the repository and navigate to the root directory.
2. Install the necessary NPM dependencies:
   ```bash
   npm install
   ```

### Configuration
3. Create an environment variables file. Copy the provided `.env.example` file (or create your own `.env` file from scratch):
   ```bash
   cp .env.example .env
   ```
4. Open the `.env` file and populate it with your actual API keys.

### Running the App
5. Start the Electron application in development mode:
   ```bash
   npm start
   ```

### Packaging
To build executable packages for your operating system (e.g., `.zip`, `.squirrel` installer for Windows, `.dmg` for Mac):
```bash
npm run make
```
