import {
  Activity,
  BookOpenCheck,
  Box,
  Bug,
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
    title: '1 · Learn & Reference',
    subtitle: 'Component textbook, guided classroom labs & hardware lab kit',
    items: [
      { id: 'components', label: 'Components', icon: BookOpenCheck },
      { id: 'guide', label: 'Labs', icon: GraduationCap },
      { id: 'kit', label: 'Lab Kit', icon: Wrench },
    ],
  },
  {
    id: 'architecture',
    title: '2 · AI & Architecture',
    subtitle: 'UML specs, walked 5D stories, EPOC quorum, concept sketches & teams',
    items: [
      { id: 'uml', label: 'UML→Scheme', icon: GitBranch },
      { id: 'teams', label: 'TEAMs', icon: Users },
      { id: 'idea', label: 'Idea', icon: Sparkles },
      { id: 'sketch', label: 'Napkin', icon: PenTool },
      { id: 'epoc', label: 'EPOC', icon: Globe2 },
      { id: 'quadbit5d', label: '5D→1D', icon: Grid3X3 },
      { id: 'narrative', label: '3D+t', icon: Compass },
    ],
  },
  {
    id: 'design_code',
    title: '3 · Design & Code',
    subtitle: 'Qt<T> UI designer, HWA cascade editor, FSM, Lisp/ASM, 6NF & header library',
    items: [
      { id: 'wysiwyg', label: 'Qt<T>', icon: LayoutTemplate },
      { id: 'hwa', label: 'HWA Edit', icon: Sparkles },
      { id: 'handlers', label: 'FSM', icon: Workflow },
      { id: 'logic', label: 'Code', icon: Code2 },
      { id: 'datastore', label: '6NF', icon: HardDrive },
      { id: 'library', label: 'QT<T> Lib', icon: Layers },
    ],
  },
  {
    id: 'verify_hw',
    title: '4 · Simulate, Verify & Hardware',
    subtitle: 'Oscilloscope, VM debugger, pinout sim, HTTP mirror, mesh & flash bundle',
    items: [
      { id: 'oscilloscope', label: 'Scope 5D→()', icon: Activity },
      { id: 'voxel', label: 'Voxel 5D', icon: Box },
      { id: 'tensor', label: '5D 3D', icon: Box },
      { id: 'debug', label: 'VM', icon: Bug },
      { id: 'trace', label: 'Sim', icon: Cpu },
      { id: 'http', label: 'HTTP / fb1', icon: Globe },
      { id: 'cqnlnet', label: 'CQNL_NET A|B', icon: Radio },
      { id: 'package', label: 'ZIP', icon: FolderArchive },
    ],
  },
];
