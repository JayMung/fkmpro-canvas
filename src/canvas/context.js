import { createContext, useContext } from 'react';
// Editor actions made available to node and edge components.
export const EditorContext = createContext(null);
export const useEditor = () => useContext(EditorContext);
