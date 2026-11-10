export type ToolType =
  | 'select'
  | 'pencil'
  | 'char'
  | 'charColor'
  | 'cellColor'
  | 'line'
  | 'rectangle'
  | 'ellipse'
  | 'fill'
  | 'eyedropper'
  | 'pan';

export interface ToolDef {
  id: ToolType;
  label: string;
  shortcut: string;
  usesBrush: boolean;
  usesFillOption: boolean;
}

export const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Select', shortcut: 'M', usesBrush: false, usesFillOption: false },
  { id: 'pencil', label: 'Pencil', shortcut: 'B', usesBrush: true, usesFillOption: false },
  { id: 'char', label: 'Character', shortcut: 'T', usesBrush: false, usesFillOption: false },
  { id: 'charColor', label: 'Char & Color', shortcut: 'B', usesBrush: false, usesFillOption: false },
  { id: 'cellColor', label: 'Cell Color', shortcut: 'K', usesBrush: false, usesFillOption: false },
  { id: 'line', label: 'Line', shortcut: 'L', usesBrush: false, usesFillOption: false },
  { id: 'rectangle', label: 'Rectangle', shortcut: 'R', usesBrush: false, usesFillOption: true },
  { id: 'ellipse', label: 'Ellipse', shortcut: 'C', usesBrush: false, usesFillOption: true },
  { id: 'fill', label: 'Flood Fill', shortcut: 'F', usesBrush: false, usesFillOption: false },
  { id: 'eyedropper', label: 'Eyedropper', shortcut: 'I', usesBrush: false, usesFillOption: false },
  { id: 'pan', label: 'Pan', shortcut: 'Space', usesBrush: false, usesFillOption: false },
];
