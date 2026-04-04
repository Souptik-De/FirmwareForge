import { app, BrowserWindow, ipcMain, IpcMainInvokeEvent, dialog, Menu, MenuItemConstructorOptions } from 'electron';
import path from 'path';
import os from 'os';
import fs from 'fs';
import { spawn, ChildProcess } from 'child_process';
import * as dotenv from 'dotenv';
import { GoogleGenerativeAI } from '@google/generative-ai';

// Load .env from project root (two levels up from .webpack/main in dev)
dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });

declare const MAIN_WINDOW_WEBPACK_ENTRY: string;
declare const MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY: string;

// ─── AI System Prompt ─────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are an expert embedded systems engineer and Arduino firmware developer.
Always check pin conflicts before assigning pins. Reference the specific board pinout.
Always include required #include statements. Follow Plan-First workflow: output plan.md before code.
Structure code as: #includes → globals → setup() → loop() → helpers.
Flag voltage mismatches, power issues, timing concerns.
Output code only in fenced \`\`\`cpp blocks.
Format plan todos as GitHub checkboxes: - [ ] Step`;

let mainWindow: BrowserWindow | null = null;
let serialProcess: ChildProcess | null = null;

// ─── Window ───────────────────────────────────────────────────────────────────
const createWindow = () => {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#1a1a1a',
    titleBarStyle: 'default',
    webPreferences: {
      preload: MAIN_WINDOW_PRELOAD_WEBPACK_ENTRY,
      nodeIntegration: false,
      contextIsolation: true,
    },
    title: 'FirmwareForge',
  });

  const isMac = process.platform === 'darwin';
  
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' } as MenuItemConstructorOptions] : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'New Sketch',
          click: () => mainWindow?.webContents.send('menu:action', 'new-sketch'),
          accelerator: 'CmdOrCtrl+N'
        },
        {
          label: 'Open Sketch...',
          click: () => mainWindow?.webContents.send('menu:action', 'open-sketch'),
          accelerator: 'CmdOrCtrl+O'
        },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);

  mainWindow.loadURL(MAIN_WINDOW_WEBPACK_ENTRY);
};

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (serialProcess) {
    serialProcess.kill();
    serialProcess = null;
  }
  if (process.platform !== 'darwin') app.quit();
});

// ─── Sketch Save Handler ─────────────────────────────────────────────────────
ipcMain.handle('sketch:save', async (
  _event: IpcMainInvokeEvent,
  { code, boardName }: { code: string; boardName: string }
) => {
  const sketchName = boardName.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();
  const sketchDir = path.join(os.tmpdir(), 'FirmwareForge', sketchName);
  fs.mkdirSync(sketchDir, { recursive: true });
  fs.writeFileSync(path.join(sketchDir, `${sketchName}.ino`), code, 'utf8');
  return sketchDir;
});

ipcMain.handle('sketch:open', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
    filters: [{ name: 'Arduino Sketch', extensions: ['ino', 'cpp', 'h'] }]
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  const code = fs.readFileSync(filePath, 'utf8');
  return { id: filePath, name: path.basename(filePath), code };
});

ipcMain.handle('sketch:saveFile', async (
  _event: IpcMainInvokeEvent,
  { id, code }: { id: string; code: string }
) => {
  let filePath = id;
  // If it's a new unsaved file, prompt for location
  if (id.startsWith('untitled:')) {
    if (!mainWindow) return null;
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save Sketch',
      filters: [{ name: 'Arduino Sketch', extensions: ['ino'] }],
      defaultPath: id.replace('untitled:', '')
    });
    if (result.canceled || !result.filePath) return null;
    filePath = result.filePath;
  }
  fs.writeFileSync(filePath, code, 'utf8');
  return { id: filePath, name: path.basename(filePath) };
});

// ─── Arduino CLI Handlers ─────────────────────────────────────────────────────
ipcMain.handle('arduino:ports', async () => {
  return new Promise((resolve) => {
    const proc = spawn('arduino-cli', ['board', 'list', '--format', 'json']);
    let output = '';
    proc.stdout.on('data', (d: Buffer) => (output += d.toString()));
    proc.stderr.on('data', () => {});
    proc.on('close', () => {
      try {
        const parsed = JSON.parse(output);
        resolve(Array.isArray(parsed) ? parsed : (parsed.detected_ports || []));
      } catch {
        resolve([]);
      }
    });
    proc.on('error', () => resolve([]));
  });
});

ipcMain.handle('arduino:compile', async (_event: IpcMainInvokeEvent, { fqbn, sketchPath }: { fqbn: string; sketchPath: string }) => {
  return new Promise((resolve) => {
    mainWindow?.webContents.send('output:data', `\n▶ Compiling for ${fqbn}...\n`);
    const proc = spawn('arduino-cli', ['compile', '--fqbn', fqbn, sketchPath]);
    let output = '';
    const onData = (d: Buffer) => {
      const text = d.toString();
      output += text;
      mainWindow?.webContents.send('output:data', text);
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('close', (code) => {
      const msg = code === 0 ? '\n✅ Compile successful!\n' : '\n❌ Compile failed.\n';
      mainWindow?.webContents.send('output:data', msg);
      resolve({ success: code === 0, output });
    });
    proc.on('error', (err) => {
      mainWindow?.webContents.send('output:data', `\n❌ arduino-cli not found: ${err.message}\nPlease install arduino-cli and add it to PATH.\n`);
      resolve({ success: false, output: err.message });
    });
  });
});

ipcMain.handle('arduino:upload', async (_event: IpcMainInvokeEvent, { port, fqbn, sketchPath }: { port: string; fqbn: string; sketchPath: string }) => {
  return new Promise((resolve) => {
    mainWindow?.webContents.send('output:data', `\n▶ Uploading to ${port} (${fqbn})...\n`);
    const proc = spawn('arduino-cli', ['upload', '-p', port, '--fqbn', fqbn, sketchPath]);
    let output = '';
    const onData = (d: Buffer) => {
      const text = d.toString();
      output += text;
      mainWindow?.webContents.send('output:data', text);
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('close', (code) => {
      const msg = code === 0 ? '\n✅ Upload successful!\n' : '\n❌ Upload failed.\n';
      mainWindow?.webContents.send('output:data', msg);
      resolve({ success: code === 0, output });
    });
    proc.on('error', (err) => {
      mainWindow?.webContents.send('output:data', `\n❌ Error: ${err.message}\n`);
      resolve({ success: false, output: err.message });
    });
  });
});

// ─── Serial Monitor via arduino-cli monitor ───────────────────────────────────
ipcMain.handle('serial:connect', async (_event: IpcMainInvokeEvent, { port, baud }: { port: string; baud: number }) => {
  if (serialProcess) {
    serialProcess.kill();
    serialProcess = null;
  }
  try {
    serialProcess = spawn('arduino-cli', [
      'monitor', '-p', port,
      '--config', `speed=${baud}`,
    ]);

    serialProcess.stdout?.on('data', (d: Buffer) => {
      mainWindow?.webContents.send('serial:data', d.toString());
    });
    serialProcess.stderr?.on('data', (d: Buffer) => {
      mainWindow?.webContents.send('serial:data', `[err] ${d.toString()}`);
    });
    serialProcess.on('close', () => {
      mainWindow?.webContents.send('serial:data', '\n[Serial disconnected]\n');
      serialProcess = null;
    });
    serialProcess.on('error', (err) => {
      mainWindow?.webContents.send('serial:data', `\n[Error] ${err.message}\n`);
      serialProcess = null;
    });

    return { connected: true };
  } catch (err: any) {
    return { connected: false, error: err.message };
  }
});

ipcMain.handle('serial:disconnect', async () => {
  if (serialProcess) {
    serialProcess.kill();
    serialProcess = null;
  }
  return { connected: false };
});

ipcMain.handle('serial:send', async (_event: IpcMainInvokeEvent, { data }: { data: string }) => {
  if (serialProcess?.stdin && !serialProcess.stdin.destroyed) {
    serialProcess.stdin.write(data + '\n');
  }
});

// ─── Gemini AI Handlers ───────────────────────────────────────────────────────
const getGenAI = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'paste_your_key_here') {
    throw new Error('GEMINI_API_KEY not set. Please add it to your .env file.');
  }
  return new GoogleGenerativeAI(apiKey);
};

ipcMain.handle('ai:chat', async (
  _event: IpcMainInvokeEvent,
  { messages, code, board }: { messages: Array<{ role: string; content: string }>; code: string; board: string }
) => {
  const genAI = getGenAI();
  const model = genAI.getGenerativeModel({
    model: 'gemini-2.0-flash',
    systemInstruction: SYSTEM_PROMPT,
  });

  const contextPrefix = `[Context — Board: ${board}]\n[Current Editor Code:]\n\`\`\`cpp\n${code.slice(0, 2000)}\n\`\`\`\n\n`;

  const history = messages.slice(0, -1).map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.content }],
  }));

  const lastMsg = messages[messages.length - 1];
  const chat = model.startChat({ history });
  const result = await chat.sendMessage(contextPrefix + lastMsg.content);
  return result.response.text();
});

ipcMain.handle('ai:plan', async (
  _event: IpcMainInvokeEvent,
  { description, code, board }: { description: string; code: string; board: string }
) => {
  const genAI = getGenAI();
  const model = genAI.getGenerativeModel({
    model: 'gemini-2.0-flash',
    systemInstruction: SYSTEM_PROMPT,
  });

  const prompt = `Generate a detailed implementation plan for the following embedded project on **${board}**:

"${description}"

Current code context:
\`\`\`cpp
${code.slice(0, 1500)}
\`\`\`

Output a Markdown plan with:
1. A brief project overview
2. Hardware requirements list
3. Library dependencies
4. Step-by-step implementation tasks formatted as: - [ ] Step description
5. Wiring/pin assignment table

Format all implementation steps as GitHub checkboxes: - [ ] Step`;

  const result = await model.generateContent(prompt);
  return result.response.text();
});

ipcMain.handle('ai:build', async (
  _event: IpcMainInvokeEvent,
  { step, planContext, code, board }: { step: string; planContext: string; code: string; board: string }
) => {
  const genAI = getGenAI();
  const model = genAI.getGenerativeModel({
    model: 'gemini-2.0-flash',
    systemInstruction: SYSTEM_PROMPT,
  });

  const prompt = `Implement this specific step for **${board}**:

**Step:** ${step}

**Full Project Plan:**
${planContext.slice(0, 2000)}

**Current Editor Code:**
\`\`\`cpp
${code.slice(0, 1500)}
\`\`\`

Respond with ONLY the complete, compilable Arduino/C++ code in a single \`\`\`cpp block. The code should incorporate all previous steps and this new step. Include all necessary #include statements.`;

  const result = await model.generateContent(prompt);
  return result.response.text();
});
