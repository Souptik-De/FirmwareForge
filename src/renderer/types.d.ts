export type Message = { role: 'user' | 'assistant'; content: string; proposedCode?: string; diffState?: 'pending' | 'accepted' | 'rejected' };

declare global {
  interface Window {
    electronAPI: {
      openSketch: () => Promise<{ id: string; name: string; code: string } | null>;
      saveFileSketch: (args: { id: string; code: string }) => Promise<{ id: string; name: string } | null>;
      saveSketch: (args: { code: string; boardName: string }) => Promise<string>;
      getPorts: () => Promise<any[]>;
      compile: (args: { fqbn: string; sketchPath: string }) => Promise<{ success: boolean; output: string }>;
      upload: (args: { port: string; fqbn: string; sketchPath: string }) => Promise<{ success: boolean; output: string }>;
      serialConnect: (args: { port: string; baud: number }) => Promise<{ connected: boolean }>;
      serialDisconnect: () => Promise<{ connected: boolean }>;
      serialSend: (args: { data: string }) => Promise<void>;
      onSerialData: (cb: (data: string) => void) => () => void;
      onOutputData: (cb: (data: string) => void) => () => void;
      onMenuAction: (cb: (action: string) => void) => () => void;
      aiChat: (args: { messages: Message[]; code: string; board: string }) => Promise<string>;
      aiPlan: (args: { description: string; code: string; board: string }) => Promise<string>;
      aiGenerateTodos: (args: { planContext: string; board: string }) => Promise<string>;
      aiBuild: (args: { step: string; planContext: string; code: string; board: string }) => Promise<string>;
      aiChatGuide: (args: { messages: Message[]; code: string; board: string }) => Promise<string>;
      aiFastBuild: (args: { request: string; code: string; board: string }) => Promise<string>;
      aiGenerateCircuit: (args: { code: string; board: string }) => Promise<string>;
      // Board & Library Manager
      searchCores: (args: { query: string }) => Promise<any[]>;
      installCore: (args: { core: string }) => Promise<{ success: boolean; output: string }>;
      searchLibs: (args: { query: string }) => Promise<any[]>;
      installLib: (args: { library: string }) => Promise<{ success: boolean; output: string }>;
    };
  }
}
