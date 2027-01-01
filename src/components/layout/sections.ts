import { Compass, Library, ArrowDownToLine, MonitorPlay, Settings } from 'lucide-react';
import type { RoutePage } from '../../app/AppContext';
export const sections: { id: RoutePage; label: string; icon: typeof Compass }[] = [
  { id: 'cinema', label: 'Discover', icon: Compass },
  { id: 'library', label: 'My library', icon: Library },
  { id: 'offline', label: 'Offline media', icon: MonitorPlay },
  { id: 'downloads', label: 'Download Center', icon: ArrowDownToLine },
  { id: 'settings', label: 'Settings', icon: Settings }
];
