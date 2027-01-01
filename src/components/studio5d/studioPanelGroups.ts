import {
  Activity,
  BookOpenCheck,
  Box,
  Code2,
  Compass,
  Cpu,
  FolderArchive,
  GitBranch,
  Globe,
  Globe2,
  GraduationCap,
  Grid3X3,
  HardDrive,
  Layers,
  LayoutTemplate,
  PenTool,
  Radio,
  Sparkles,
  Users,
  Workflow,
  Wrench,
  Bug,
} from 'lucide-react';
import type { IdeMc5dTab } from '../../engine/ide_mc5d_map';

export type StudioPanelTarget =
  | IdeMc5dTab
  | 'epoc'
  | 'uml'
  | 'cqnlnet'
  | 'oscilloscope'
  | 'teams'
  | 'components';

export interface StudioPanelGroup {
  id: string;
  title: string;
  subtitle: string;
  items: ReadonlyArray<{
    id: StudioPanelTarget;
    label: string;
    icon: typeof Box;
  }>;
}

export const IDE_PANEL_GROUPS: ReadonlyArray<StudioPanelGroup> = [
  {
    id: 'learn',
    title: '1 · Learn from Textbook & Examples',
    subtitle: 'Component reference, classroom labs & live architecture lenses',
    items: [
      { id: 'components', label: 'Components', icon: BookOpenCheck },
      { id: 'guide', label: 'Labs', icon: GraduationCap },
      { id: 'kit', label: 'Lab Kit', icon: Wrench },
      { id: 'oscilloscope', label: 'Scope 5D→()', icon: Activity },
      { id: 'epoc', label: 'EPOC', icon: Globe2 },
      { id: 'quadbit5d', label: '5D→1D', icon: Grid3X3 },
      { id: 'narrative', label: '3D+t', icon: Compass },
      { id: 'voxel', label: 'Voxel 5D', icon: Box },
      { id: 'tensor', label: '5D 3D', icon: Box },
    ],
  },
  {
    id: 'ai_app',
    title: '2 · Use AI to Build App',
    subtitle: 'Specification drafting, napkin concepts & multi-team LLM staffing',
    items: [
      { id: 'uml', label: 'UML→Scheme', icon: GitBranch },
      { id: 'idea', label: 'Idea', icon: Sparkles },
      { id: 'sketch', label: 'Napkin', icon: PenTool },
      { id: 'teams', label: 'TEAMs', icon: Users },
    ],
  },
  {
    id: 'manual_build',
    title: '3 · Build Manually + AI Sub-Components',
    subtitle: 'Direct editing, runtime verification, mesh testing & firmware export',
    items: [
      { id: 'wysiwyg', label: 'Qt<T>', icon: LayoutTemplate },
      { id: 'hwa', label: 'HWA Edit', icon: Sparkles },
      { id: 'handlers', label: 'FSM', icon: Workflow },
      { id: 'logic', label: 'Code', icon: Code2 },
      { id: 'datastore', label: '6NF', icon: HardDrive },
      { id: 'library', label: 'QT<T> Lib', icon: Layers },
      { id: 'http', label: 'HTTP / fb1', icon: Globe },
      { id: 'debug', label: 'VM', icon: Bug },
      { id: 'trace', label: 'Sim', icon: Cpu },
      { id: 'cqnlnet', label: 'CQNL_NET A|B', icon: Radio },
      { id: 'package', label: 'ZIP', icon: FolderArchive },
    ],
  },
];
