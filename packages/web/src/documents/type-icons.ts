import type { DocType } from "@flux/core";
import {
  ClipboardCheck,
  FileChartColumn,
  FileText,
  type LucideIcon,
  NotebookText,
  Presentation,
  Rocket,
  Stamp,
} from "lucide-react";

const ICONS: Partial<Record<DocType, LucideIcon>> = {
  "plano-executivo": Presentation,
  plano: NotebookText,
  conferencia: ClipboardCheck,
  relatorio: FileChartColumn,
  "pedido-aprovacao": Stamp,
  "roteiro-deploy": Rocket,
};

export const iconOfType = (type: DocType): LucideIcon => ICONS[type] ?? FileText;
