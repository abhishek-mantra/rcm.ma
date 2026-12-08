import { createContext, useContext } from "react";
import { PERSONAS, type Persona } from "./data/refdata";

export interface AppState {
  /** "all" or a clinic id. */
  clinicId: string;
  persona: Persona;
}

export const AppContext = createContext<AppState>({ clinicId: "all", persona: PERSONAS[0] });
export const useApp = () => useContext(AppContext);
