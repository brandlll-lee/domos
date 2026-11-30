import { createContext, useContext } from "react";

export type ProjectView = {
  botId?: number;
  scope?: string;
  binding?: number;
  path?: string;
  expanded?: string[];
  query?: string;
  scroll?: number;
  line?: number;
};

export const ProjectContext = createContext<{
  state: ProjectView;
  update: (patch: Partial<ProjectView>) => void;
  reference: (reference: { label: string; text: string }) => Promise<boolean>;
} | null>(null);

export const useProject = () => useContext(ProjectContext);
