'use client';

import { FLOOR_PLAN_ELEMENT_TYPE_LABELS, type FloorPlanElementType } from '@dcam/contracts';
import {
  AlertTriangle,
  Box,
  DoorClosed,
  Eye,
  EyeOff,
  Hand,
  Lock,
  MousePointer,
  PanelTop,
  Plus,
  Rows3,
  Search,
  ShieldAlert,
  Square,
  Type,
  Unlock,
  Wind,
  Zap,
} from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { DraftElement, EditorToolMode } from '../floor-plan-editor.state';

interface FloorPlanPaletteProps {
  readonly readOnly: boolean;
  readonly activeTool: EditorToolMode;
  readonly elements: readonly DraftElement[];
  readonly selectedIds: readonly string[];
  readonly onSelectTool: (tool: EditorToolMode) => void;
  readonly onOpenRoomPicker: () => void;
  readonly onOpenRowPicker: () => void;
  readonly onQuickPlaceElement: (
    type: Exclude<FloorPlanElementType, 'ROOM' | 'ROW_OUTLINE'>,
  ) => void;
  readonly onSelectElement: (elementId: string) => void;
  readonly onToggleVisibility: (elementId: string) => void;
  readonly onToggleLock: (elementId: string) => void;
}

const DRAW_PALETTE_ITEMS: ReadonlyArray<{
  readonly type: Exclude<FloorPlanElementType, 'ROOM' | 'ROW_OUTLINE'>;
  readonly label: string;
  readonly icon: React.ComponentType<{ className?: string }>;
}> = [
  { type: 'WALL', label: 'Wall', icon: Square },
  { type: 'DOOR', label: 'Door', icon: DoorClosed },
  { type: 'WINDOW', label: 'Window', icon: PanelTop },
  { type: 'COLUMN', label: 'Column', icon: Box },
  { type: 'AISLE', label: 'Aisle', icon: Wind },
  { type: 'RESTRICTED_ZONE', label: 'Restricted Area', icon: ShieldAlert },
  { type: 'UTILITY_ZONE', label: 'Utility Area', icon: Zap },
  { type: 'ANNOTATION', label: 'Annotation', icon: Type },
];

export function FloorPlanPalette({
  readOnly,
  activeTool,
  elements,
  selectedIds,
  onSelectTool,
  onOpenRoomPicker,
  onOpenRowPicker,
  onQuickPlaceElement,
  onSelectElement,
  onToggleVisibility,
  onToggleLock,
}: FloorPlanPaletteProps) {
  const [search, setSearch] = React.useState('');
  const selectedSet = new Set(selectedIds);

  const filteredElements = React.useMemo(() => {
    const term = search.trim().toLowerCase();
    const sorted = [...elements].sort((a, b) => b.zIndex - a.zIndex);
    if (!term) return sorted;
    return sorted.filter((el) => {
      const hay =
        `${el.name} ${el.elementType} ${el.linkedRoomCode ?? ''} ${el.linkedRowCode ?? ''}`.toLowerCase();
      return hay.includes(term);
    });
  }, [elements, search]);

  return (
    <aside className="flex w-full shrink-0 flex-col gap-3 rounded-lg border border-border bg-card p-3 shadow-xs lg:w-64">
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Navigation Tools
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            type="button"
            variant={activeTool === 'SELECT' ? 'default' : 'outline'}
            size="sm"
            onClick={() => onSelectTool('SELECT')}
          >
            <MousePointer className="h-3.5 w-3.5" />
            <span>Select (V)</span>
          </Button>
          <Button
            type="button"
            variant={activeTool === 'PAN' ? 'default' : 'outline'}
            size="sm"
            onClick={() => onSelectTool('PAN')}
          >
            <Hand className="h-3.5 w-3.5" />
            <span>Pan (H)</span>
          </Button>
        </div>
      </div>

      {!readOnly ? (
        <>
          <div className="border-t border-border pt-2">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Facility Entities
            </p>
            <div className="space-y-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-start"
                onClick={onOpenRoomPicker}
              >
                <Plus className="h-3.5 w-3.5 text-sky-500" />
                <span>Place Existing Room</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full justify-start"
                onClick={onOpenRowPicker}
              >
                <Rows3 className="h-3.5 w-3.5 text-sky-500" />
                <span>Place Existing Row</span>
              </Button>
            </div>
          </div>

          <div className="border-t border-border pt-2">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Architectural &amp; Zones
            </p>
            <div className="space-y-1">
              {DRAW_PALETTE_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTool === item.type;
                return (
                  <div key={item.type} className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant={isActive ? 'default' : 'outline'}
                      size="sm"
                      className="flex-1 justify-start"
                      onClick={() => onSelectTool(item.type)}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 w-8 px-0"
                      title={`Quick add ${item.label} to center`}
                      aria-label={`Quick add ${item.label}`}
                      onClick={() => onQuickPlaceElement(item.type)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Switch to or create a Draft version to add or reposition elements.</span>
        </div>
      )}

      {/* Objects & Layers Explorer */}
      <div className="flex min-h-0 flex-1 flex-col border-t border-border pt-2">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Elements ({elements.length})
          </p>
        </div>
        <div className="relative mb-2">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            className="h-8 pl-8 text-xs"
            placeholder="Search rooms, rows, labels..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="max-h-60 space-y-1 overflow-y-auto pr-1">
          {filteredElements.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              {elements.length === 0 ? 'No elements on canvas yet.' : 'No matching elements.'}
            </p>
          ) : (
            filteredElements.map((el) => {
              const isSelected = selectedSet.has(el.id);
              return (
                <div
                  key={el.id}
                  className={cn(
                    'flex items-center justify-between gap-1 rounded-md border px-2 py-1.5 text-xs transition-colors',
                    isSelected
                      ? 'border-sky-500 bg-sky-500/10 text-foreground'
                      : 'border-transparent hover:bg-muted',
                  )}
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate text-left"
                    onClick={() => onSelectElement(el.id)}
                  >
                    <p className="truncate font-medium">{el.name}</p>
                    <p className="truncate font-mono text-[10px] text-muted-foreground">
                      {FLOOR_PLAN_ELEMENT_TYPE_LABELS[el.elementType]}
                      {el.linkedRoomCode ? ` · ${el.linkedRoomCode}` : ''}
                      {el.linkedRowCode ? ` · ${el.linkedRowCode}` : ''}
                    </p>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      className="rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground"
                      title={el.isVisible ? 'Hide element' : 'Show element'}
                      aria-label={el.isVisible ? `Hide ${el.name}` : `Show ${el.name}`}
                      disabled={readOnly}
                      onClick={() => onToggleVisibility(el.id)}
                    >
                      {el.isVisible ? (
                        <Eye className="h-3.5 w-3.5" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5 text-amber-500" />
                      )}
                    </button>
                    <button
                      type="button"
                      className="rounded p-1 text-muted-foreground hover:bg-background hover:text-foreground"
                      title={el.isLocked ? 'Unlock element' : 'Lock element'}
                      aria-label={el.isLocked ? `Unlock ${el.name}` : `Lock ${el.name}`}
                      disabled={readOnly}
                      onClick={() => onToggleLock(el.id)}
                    >
                      {el.isLocked ? (
                        <Lock className="h-3.5 w-3.5 text-amber-500" />
                      ) : (
                        <Unlock className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}
