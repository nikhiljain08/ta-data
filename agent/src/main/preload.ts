import { contextBridge, ipcRenderer } from "electron";
import { exposePreload } from "./ipc";

exposePreload(contextBridge, ipcRenderer);
