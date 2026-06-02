interface ElectronAPI {
  platform: string;
  setTheme: (isDark: boolean) => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export {};
