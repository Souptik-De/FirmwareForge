import { contextBridge, ipcRenderer } from 'electron';

type Message = { role: 'user' | 'assistant'; content: string };

contextBridge.exposeInMainWorld('electronAPI', {
  // Sketch
  saveSketch: (args: { code: string; boardName: string }) =>
    ipcRenderer.invoke('sketch:save', args),
  openSketch: () => ipcRenderer.invoke('sketch:open'),
  saveFileSketch: (args: { id: string; code: string }) =>
    ipcRenderer.invoke('sketch:saveFile', args),

  // Arduino CLI
  getPorts: () => ipcRenderer.invoke('arduino:ports'),
  compile: (args: { fqbn: string; sketchPath: string }) =>
    ipcRenderer.invoke('arduino:compile', args),
  upload: (args: { port: string; fqbn: string; sketchPath: string }) =>
    ipcRenderer.invoke('arduino:upload', args),

  // Serial Monitor
  serialConnect: (args: { port: string; baud: number }) =>
    ipcRenderer.invoke('serial:connect', args),
  serialDisconnect: () => ipcRenderer.invoke('serial:disconnect'),
  serialSend: (args: { data: string }) =>
    ipcRenderer.invoke('serial:send', args),
  onSerialData: (cb: (data: string) => void) => {
    const handler = (_: unknown, data: string) => cb(data);
    ipcRenderer.on('serial:data', handler);
    return () => ipcRenderer.removeListener('serial:data', handler);
  },

  // Compile/Upload output stream
  onOutputData: (cb: (data: string) => void) => {
    const handler = (_: unknown, data: string) => cb(data);
    ipcRenderer.on('output:data', handler);
    return () => ipcRenderer.removeListener('output:data', handler);
  },

  // AI
  aiChat: (args: { messages: Message[]; code: string; board: string }) =>
    ipcRenderer.invoke('ai:chat', args),
  aiPlan: (args: { description: string; code: string; board: string }) =>
    ipcRenderer.invoke('ai:plan', args),
  aiGenerateTodos: (args: { planContext: string; board: string }) =>
    ipcRenderer.invoke('ai:generateTodos', args),
  aiBuild: (args: { step: string; planContext: string; code: string; board: string }) =>
    ipcRenderer.invoke('ai:build', args),
  aiChatGuide: (args: { messages: Message[]; code: string; board: string }) =>
    ipcRenderer.invoke('ai:chatGuide', args),
  aiFastBuild: (args: { request: string; code: string; board: string }) =>
    ipcRenderer.invoke('ai:fastBuild', args),
  aiGenerateCircuit: (args: { code: string; board: string }) =>
    ipcRenderer.invoke('ai:generateCircuit', args),

  // Board & Library Manager
  searchCores: (args: { query: string }) =>
    ipcRenderer.invoke('arduino:coreSearch', args),
  installCore: (args: { core: string }) =>
    ipcRenderer.invoke('arduino:coreInstall', args),
  searchLibs: (args: { query: string }) =>
    ipcRenderer.invoke('arduino:libSearch', args),
  installLib: (args: { library: string }) =>
    ipcRenderer.invoke('arduino:libInstall', args),

  // Menu Actions
  onMenuAction: (cb: (action: string) => void) => {
    const handler = (_: unknown, action: string) => cb(action);
    ipcRenderer.on('menu:action', handler);
    return () => ipcRenderer.removeListener('menu:action', handler);
  },
});
