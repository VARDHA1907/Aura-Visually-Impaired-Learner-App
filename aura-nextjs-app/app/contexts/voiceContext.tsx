"use client";
import { createContext, useState, ReactNode } from "react";

interface VoiceContextProps {
  command: string;
  setCommand: (cmd: string) => void;
}

export const VoiceContext = createContext<VoiceContextProps | undefined>(undefined);

export const VoiceProvider = ({ children }: { children: ReactNode }) => {
  const [command, setCommand] = useState<string>("");

  return (
    <VoiceContext.Provider value={{ command, setCommand }}>
      {children}
    </VoiceContext.Provider>
  );
};
